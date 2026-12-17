use std::{
    collections::{HashMap, HashSet},
    fs,
    io::{self, ErrorKind},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicUsize, Ordering},
        Arc,
    },
    time::Duration,
};

#[cfg(test)]
use std::future::Future;

use buttplug_client::{
    device::{ClientDeviceCommandValue, ClientDeviceOutputCommand},
    ButtplugClient, ButtplugClientDevice,
};
use buttplug_client_in_process::ButtplugInProcessClientConnectorBuilder;
use buttplug_core::message::OutputType;
use buttplug_server::{device::ServerDeviceManagerBuilder, ButtplugServerBuilder};
use buttplug_server_device_config::{load_protocol_configs, SimulatedDeviceConfigEntry};
use buttplug_server_hwmgr_btleplug::BtlePlugCommunicationManagerBuilder;
use buttplug_server_hwmgr_lovense_connect::LovenseConnectServiceCommunicationManagerBuilder;
#[cfg(any(target_os = "windows", target_os = "linux"))]
use buttplug_server_hwmgr_lovense_dongle::LovenseHIDDongleCommunicationManagerBuilder;
use buttplug_server_hwmgr_serial::SerialPortCommunicationManagerBuilder;
use serde::Serialize;
use tokio::{
    sync::{mpsc, Mutex},
    time::Instant,
};

const DEFAULT_CLIENT_NAME: &str = "LoveLoL";
const VIRTUAL_DEVICES_FILE_NAME: &str = "virtual-devices.json";

#[derive(Clone)]
pub struct ButtplugService {
    inner: Arc<Mutex<ButtplugInner>>,
    lifecycle_lock: Arc<Mutex<()>>,
    virtual_devices_path: PathBuf,
    device_output_locks: Arc<Mutex<HashMap<u32, Arc<Mutex<()>>>>>,
    device_queues: Arc<Mutex<HashMap<u32, mpsc::UnboundedSender<DeviceQueueMessage>>>>,
    #[cfg(test)]
    test_queue_sender: Option<mpsc::UnboundedSender<QueuedAction>>,
    queued_actions: Arc<AtomicUsize>,
    last_error: Arc<Mutex<Option<String>>>,
}

#[derive(Default)]
struct ButtplugInner {
    client: Option<Arc<ButtplugClient>>,
    enabled_device_indices: HashSet<u32>,
    manual_action_generations: HashMap<u32, u64>,
    manual_intensities: HashMap<u32, f64>,
    scanning: bool,
    generation: u64,
    virtual_devices: Vec<SimulatedDeviceConfigEntry>,
}

pub(crate) struct QueuedAction {
    device: ButtplugClientDevice,
    generation: u64,
    manual_generation: u64,
    intensity: f64,
    duration_ms: u32,
    started_at: Instant,
}

enum DeviceQueueMessage {
    Action(QueuedAction),
    Stop,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ButtplugStatus {
    connected: bool,
    server_name: Option<String>,
    scanning: bool,
    devices: Vec<ButtplugDevice>,
    virtual_devices: Vec<ButtplugVirtualDevice>,
    queued_actions: usize,
    last_error: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ButtplugDevice {
    index: u32,
    name: String,
    has_vibration: bool,
    detected: bool,
    connected: bool,
    receives_events: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ButtplugVirtualDevice {
    id: String,
    name: String,
    detected: bool,
    connected: bool,
}

impl ButtplugService {
    pub(crate) fn new(app_data_dir: PathBuf) -> io::Result<Self> {
        fs::create_dir_all(&app_data_dir)?;
        let virtual_devices_path = app_data_dir.join(VIRTUAL_DEVICES_FILE_NAME);
        let names = if virtual_devices_path.exists() {
            let contents = fs::read_to_string(&virtual_devices_path)?;
            serde_json::from_str::<Vec<String>>(&contents)
                .map_err(|error| io::Error::new(ErrorKind::InvalidData, error))?
        } else {
            Vec::new()
        };
        if names.iter().any(|name| {
            let trimmed = name.trim();
            trimmed.is_empty() || trimmed.chars().count() > 48
        }) {
            return Err(io::Error::new(
                ErrorKind::InvalidData,
                "La liste des appareils virtuels contient un nom invalide.",
            ));
        }
        let virtual_devices = names
            .into_iter()
            .map(|name| SimulatedDeviceConfigEntry::new("simulated-1vibe", Some(name)))
            .collect();
        let mut inner = ButtplugInner::default();
        inner.virtual_devices = virtual_devices;

        Ok(Self {
            inner: Arc::new(Mutex::new(inner)),
            lifecycle_lock: Arc::new(Mutex::new(())),
            virtual_devices_path,
            device_output_locks: Arc::new(Mutex::new(HashMap::new())),
            device_queues: Arc::new(Mutex::new(HashMap::new())),
            #[cfg(test)]
            test_queue_sender: None,
            queued_actions: Arc::new(AtomicUsize::new(0)),
            last_error: Arc::new(Mutex::new(None)),
        })
    }

    #[cfg(test)]
    fn new_for_test() -> (Self, mpsc::UnboundedReceiver<QueuedAction>) {
        let (sender, receiver) = mpsc::unbounded_channel();
        (
            Self {
                inner: Arc::new(Mutex::new(ButtplugInner::default())),
                lifecycle_lock: Arc::new(Mutex::new(())),
                virtual_devices_path: PathBuf::new(),
                device_output_locks: Arc::new(Mutex::new(HashMap::new())),
                device_queues: Arc::new(Mutex::new(HashMap::new())),
                test_queue_sender: Some(sender),
                queued_actions: Arc::new(AtomicUsize::new(0)),
                last_error: Arc::new(Mutex::new(None)),
            },
            receiver,
        )
    }

    async fn device_queue_sender(&self, index: u32) -> mpsc::UnboundedSender<DeviceQueueMessage> {
        let mut queues = self.device_queues.lock().await;
        if let Some(sender) = queues.get(&index) {
            if !sender.is_closed() {
                return sender.clone();
            }
        }

        let (sender, receiver) = mpsc::unbounded_channel();
        let service = self.clone();
        tauri::async_runtime::spawn(process_device_queue(receiver, service, index));
        queues.insert(index, sender.clone());
        sender
    }

    pub async fn connect(&self) -> Result<(), String> {
        let _lifecycle = self.lifecycle_lock.lock().await;
        let (previous_client, virtual_devices) = {
            let mut inner = self.inner.lock().await;
            inner.generation = inner.generation.wrapping_add(1);
            inner.enabled_device_indices.clear();
            inner.manual_action_generations.clear();
            inner.manual_intensities.clear();
            inner.scanning = false;
            (inner.client.take(), inner.virtual_devices.clone())
        };

        if let Some(client) = previous_client {
            disconnect_client(&client).await?;
        }

        let client = create_embedded_client(&virtual_devices).await?;

        self.inner.lock().await.client = Some(Arc::new(client));
        self.clear_last_error().await;
        Ok(())
    }

    pub async fn create_virtual_device(&self, name: &str) -> Result<(), String> {
        let name = name.trim();
        if name.is_empty() || name.chars().count() > 48 {
            return Err("Le nom doit contenir entre 1 et 48 caractères.".to_string());
        }

        let _lifecycle = self.lifecycle_lock.lock().await;
        let (previous_client, virtual_devices) = {
            let mut inner = self.inner.lock().await;
            if inner.virtual_devices.iter().any(|device| {
                device
                    .display_name()
                    .as_deref()
                    .is_some_and(|existing| existing.eq_ignore_ascii_case(name))
            }) {
                return Err("Un appareil virtuel porte déjà ce nom.".to_string());
            }

            let mut virtual_devices = inner.virtual_devices.clone();
            virtual_devices.push(SimulatedDeviceConfigEntry::new(
                "simulated-1vibe",
                Some(name.to_string()),
            ));

            inner.generation = inner.generation.wrapping_add(1);
            inner.enabled_device_indices.clear();
            inner.manual_action_generations.clear();
            inner.manual_intensities.clear();
            inner.scanning = false;
            (inner.client.take(), virtual_devices)
        };

        self.replace_virtual_devices(previous_client, virtual_devices)
            .await
    }

    pub async fn remove_virtual_device(&self, id: &str) -> Result<(), String> {
        let _lifecycle = self.lifecycle_lock.lock().await;
        let (previous_client, virtual_devices) = {
            let mut inner = self.inner.lock().await;
            let mut virtual_devices = inner.virtual_devices.clone();
            let previous_len = virtual_devices.len();
            virtual_devices.retain(|device| device.address() != id);
            if virtual_devices.len() == previous_len {
                return Err("Cet appareil virtuel n’existe plus.".to_string());
            }

            inner.generation = inner.generation.wrapping_add(1);
            inner.enabled_device_indices.clear();
            inner.manual_action_generations.clear();
            inner.manual_intensities.clear();
            inner.scanning = false;
            (inner.client.take(), virtual_devices)
        };

        self.replace_virtual_devices(previous_client, virtual_devices)
            .await
    }

    pub async fn disconnect(&self) -> Result<(), String> {
        let _lifecycle = self.lifecycle_lock.lock().await;
        let client = {
            let mut inner = self.inner.lock().await;
            inner.generation = inner.generation.wrapping_add(1);
            inner.enabled_device_indices.clear();
            inner.manual_action_generations.clear();
            inner.scanning = false;
            inner.client.take()
        };

        if let Some(client) = client {
            disconnect_client(&client).await?;
        }

        self.clear_last_error().await;
        Ok(())
    }

    pub async fn start_scanning(&self) -> Result<(), String> {
        let _lifecycle = self.lifecycle_lock.lock().await;
        let client = self.connected_client().await?;
        client.start_scanning().await.map_err(|error| {
            format!("Impossible de rechercher des appareils Buttplug : {error}")
        })?;
        self.inner.lock().await.scanning = true;
        self.clear_last_error().await;
        Ok(())
    }

    pub async fn stop_scanning(&self) -> Result<(), String> {
        let _lifecycle = self.lifecycle_lock.lock().await;
        let client = self.connected_client().await?;
        client
            .stop_scanning()
            .await
            .map_err(|error| format!("Impossible d’arrêter la recherche Buttplug : {error}"))?;
        self.inner.lock().await.scanning = false;
        self.clear_last_error().await;
        Ok(())
    }

    pub async fn set_device_receives_events(
        &self,
        index: u32,
        enabled: bool,
    ) -> Result<(), String> {
        let mut inner = self.inner.lock().await;
        let client = inner
            .client
            .as_ref()
            .filter(|client| client.connected())
            .ok_or_else(|| "Buttplug n’est pas connecté.".to_string())?;
        let device = client
            .devices()
            .remove(&index)
            .ok_or_else(|| "Cet appareil n’est plus connecté.".to_string())?;

        if !device.output_available(OutputType::Vibrate) {
            return Err("Cet appareil ne possède pas de sortie de vibration.".to_string());
        }

        if enabled {
            inner.enabled_device_indices.insert(index);
        } else {
            inner.enabled_device_indices.remove(&index);
        }
        drop(inner);
        self.clear_last_error().await;
        Ok(())
    }

    pub async fn enqueue_action(&self, intensity: f64, duration_ms: f64) -> Result<(), String> {
        let device_indices = self
            .inner
            .lock()
            .await
            .enabled_device_indices
            .iter()
            .copied()
            .collect::<Vec<_>>();

        for index in device_indices {
            self.enqueue_device_action(index, intensity, duration_ms)
                .await?;
        }

        Ok(())
    }

    pub async fn set_device_intensity(&self, index: u32, intensity: f64) -> Result<(), String> {
        if !intensity.is_finite() || !(0.0..=100.0).contains(&intensity) {
            return Err("L’intensité doit être comprise entre 0 et 100 %.".to_string());
        }

        let (device, manual_generation) = {
            let mut inner = self.inner.lock().await;
            let client = inner
                .client
                .as_ref()
                .filter(|client| client.connected())
                .ok_or_else(|| "Connecte Buttplug avant d’envoyer une action.".to_string())?;
            let device = client
                .devices()
                .remove(&index)
                .ok_or_else(|| "L’appareil sélectionné n’est plus connecté.".to_string())?;
            if !device.output_available(OutputType::Vibrate) {
                return Err(
                    "L’appareil sélectionné ne possède pas de sortie de vibration.".to_string(),
                );
            }

            let manual_generation = inner.manual_action_generations.entry(index).or_default();
            *manual_generation = manual_generation.wrapping_add(1);
            let manual_generation = *manual_generation;
            inner.manual_intensities.insert(index, intensity);
            (device, manual_generation)
        };
        let output_lock = self.device_output_lock(index).await;
        let _output = output_lock.lock().await;
        if self.manual_generation(index).await != manual_generation {
            return Ok(());
        }

        if intensity == 0.0 {
            device
                .stop()
                .await
                .map_err(|error| format!("Impossible d’arrêter la vibration : {error}"))?;
        } else {
            device
                .run_output(&ClientDeviceOutputCommand::Vibrate(
                    ClientDeviceCommandValue::Percent(intensity / 100.0),
                ))
                .await
                .map_err(|error| format!("Impossible d’envoyer l’intensité : {error}"))?;
        }
        self.clear_last_error().await;
        Ok(())
    }

    pub async fn stop_all_outputs(&self) -> Result<(), String> {
        let client = {
            let mut inner = self.inner.lock().await;
            let indices = inner
                .client
                .as_ref()
                .map(|client| client.devices().into_keys().collect::<Vec<_>>())
                .unwrap_or_default();
            for index in indices {
                let generation = inner.manual_action_generations.entry(index).or_default();
                *generation = generation.wrapping_add(1);
                inner.manual_intensities.insert(index, 0.0);
            }
            inner.client.as_ref().cloned()
        };

        let queue_senders = self
            .device_queues
            .lock()
            .await
            .values()
            .cloned()
            .collect::<Vec<_>>();
        for sender in queue_senders {
            let _ = sender.send(DeviceQueueMessage::Stop);
        }

        if let Some(client) = client.filter(|client| client.connected()) {
            client.stop_all_devices().await.map_err(|error| {
                format!("Impossible d’arrêter les appareils Buttplug : {error}")
            })?;
        }

        self.clear_last_error().await;
        Ok(())
    }

    async fn enqueue_device_action(
        &self,
        index: u32,
        intensity: f64,
        duration_ms: f64,
    ) -> Result<(), String> {
        if !intensity.is_finite() || !(0.0..=100.0).contains(&intensity) {
            return Err("L’intensité doit être comprise entre 0 et 100 %.".to_string());
        }
        if !duration_ms.is_finite()
            || duration_ms < 0.0
            || duration_ms > u32::MAX as f64
            || duration_ms.fract() != 0.0
        {
            return Err("La durée doit être un nombre entier de millisecondes valide.".to_string());
        }

        let inner = self.inner.lock().await;
        let client = inner
            .client
            .as_ref()
            .filter(|client| client.connected())
            .ok_or_else(|| "Connecte Buttplug avant d’envoyer une action.".to_string())?;
        let device = client
            .devices()
            .remove(&index)
            .ok_or_else(|| "L’appareil sélectionné n’est plus connecté.".to_string())?;
        if !device.output_available(OutputType::Vibrate) {
            return Err(
                "L’appareil sélectionné ne possède pas de sortie de vibration.".to_string(),
            );
        }

        let action = QueuedAction {
            device,
            generation: inner.generation,
            manual_generation: inner
                .manual_action_generations
                .get(&index)
                .copied()
                .unwrap_or_default(),
            intensity,
            duration_ms: duration_ms as u32,
            started_at: Instant::now(),
        };
        #[cfg(test)]
        if let Some(sender) = &self.test_queue_sender {
            self.queued_actions.fetch_add(1, Ordering::SeqCst);
            if sender.send(action).is_err() {
                self.queued_actions.fetch_sub(1, Ordering::SeqCst);
                return Err("La file d’actions Buttplug est arrêtée.".to_string());
            }
            return Ok(());
        }
        self.clear_last_error().await;
        let queue_sender = self.device_queue_sender(index).await;
        self.queued_actions.fetch_add(1, Ordering::SeqCst);
        if queue_sender
            .send(DeviceQueueMessage::Action(action))
            .is_err()
        {
            self.queued_actions.fetch_sub(1, Ordering::SeqCst);
            return Err("La file d’actions Buttplug est arrêtée.".to_string());
        }

        Ok(())
    }

    pub async fn status(&self) -> ButtplugStatus {
        let mut inner = self.inner.lock().await;
        let connected = inner
            .client
            .as_ref()
            .map(|client| client.connected())
            .unwrap_or(false);
        let server_name = inner
            .client
            .as_ref()
            .and_then(|client| client.server_name());
        let mut devices = inner
            .client
            .as_ref()
            .map(|client| client.devices())
            .unwrap_or_default()
            .into_values()
            .map(|device| ButtplugDevice {
                index: device.index(),
                name: device
                    .display_name()
                    .clone()
                    .unwrap_or_else(|| device.name().clone()),
                has_vibration: device.output_available(OutputType::Vibrate),
                detected: true,
                connected: device.connected(),
                receives_events: inner.enabled_device_indices.contains(&device.index()),
            })
            .collect::<Vec<_>>();
        devices.sort_by_key(|device| device.index);
        let virtual_devices = inner
            .virtual_devices
            .iter()
            .map(|device| {
                let name = device
                    .display_name()
                    .clone()
                    .unwrap_or_else(|| device.identifier().clone());
                let detected = devices.iter().any(|detected| detected.name == name);
                ButtplugVirtualDevice {
                    id: device.address().clone(),
                    name: name.clone(),
                    detected,
                    connected: devices
                        .iter()
                        .any(|detected| detected.name == name && detected.connected),
                }
            })
            .collect();

        inner
            .enabled_device_indices
            .retain(|index| devices.iter().any(|device| device.index == *index));

        ButtplugStatus {
            connected,
            server_name,
            scanning: inner.scanning,
            devices,
            virtual_devices,
            queued_actions: self.queued_actions.load(Ordering::SeqCst),
            last_error: self.last_error.lock().await.clone(),
        }
    }

    async fn connected_client(&self) -> Result<Arc<ButtplugClient>, String> {
        self.inner
            .lock()
            .await
            .client
            .as_ref()
            .filter(|client| client.connected())
            .cloned()
            .ok_or_else(|| "Buttplug n’est pas connecté.".to_string())
    }

    async fn clear_last_error(&self) {
        *self.last_error.lock().await = None;
    }

    async fn manual_generation(&self, index: u32) -> u64 {
        self.inner
            .lock()
            .await
            .manual_action_generations
            .get(&index)
            .copied()
            .unwrap_or_default()
    }

    async fn device_output_lock(&self, index: u32) -> Arc<Mutex<()>> {
        self.device_output_locks
            .lock()
            .await
            .entry(index)
            .or_insert_with(|| Arc::new(Mutex::new(())))
            .clone()
    }

    async fn replace_virtual_devices(
        &self,
        previous_client: Option<Arc<ButtplugClient>>,
        virtual_devices: Vec<SimulatedDeviceConfigEntry>,
    ) -> Result<(), String> {
        let names = virtual_devices
            .iter()
            .map(|device| {
                device
                    .display_name()
                    .clone()
                    .unwrap_or_else(|| device.address().clone())
            })
            .collect::<Vec<_>>();
        let was_connected = previous_client.is_some();
        if let Some(client) = previous_client {
            disconnect_client(&client).await?;
        }

        let client = if was_connected {
            Some(Arc::new(create_embedded_client(&virtual_devices).await?))
        } else {
            None
        };

        {
            let mut inner = self.inner.lock().await;
            inner.virtual_devices = virtual_devices;
            inner.client = client.clone();
        }

        if let Some(client) = client {
            client.start_scanning().await.map_err(|error| {
                format!("Impossible de relancer la recherche Buttplug : {error}")
            })?;
            self.inner.lock().await.scanning = true;
        }

        save_virtual_device_names(&self.virtual_devices_path, &names).map_err(|error| {
            format!("Impossible de sauvegarder les appareils virtuels : {error}")
        })?;
        self.clear_last_error().await;
        Ok(())
    }
}

fn save_virtual_device_names(path: &Path, names: &[String]) -> io::Result<()> {
    let contents = serde_json::to_string_pretty(names)
        .map_err(|error| io::Error::new(ErrorKind::InvalidData, error))?;
    fs::write(path, contents)
}

async fn process_device_queue(
    mut receiver: mpsc::UnboundedReceiver<DeviceQueueMessage>,
    service: ButtplugService,
    index: u32,
) {
    let mut active_actions = Vec::new();
    let mut device = None;
    let mut applied_intensity: Option<f64> = None;

    loop {
        let (generation, manual_generation, manual_intensity) = {
            let inner = service.inner.lock().await;
            (
                inner.generation,
                inner
                    .manual_action_generations
                    .get(&index)
                    .copied()
                    .unwrap_or_default(),
                inner.manual_intensities.get(&index).copied().unwrap_or(0.0),
            )
        };
        let now = Instant::now();
        let previous_count = active_actions.len();
        active_actions.retain(|action: &QueuedAction| {
            action.generation == generation
                && action.manual_generation == manual_generation
                && action.started_at + Duration::from_millis(action.duration_ms.into()) > now
        });
        service
            .queued_actions
            .fetch_sub(previous_count - active_actions.len(), Ordering::SeqCst);

        let active_action = active_actions
            .iter()
            .filter(|action| action.started_at <= now)
            .max_by(|left, right| left.intensity.total_cmp(&right.intensity));
        if let Some(action) = active_action {
            device = Some(action.device.clone());
        }
        let target_intensity = effective_intensity(
            active_actions.iter().map(|action| {
                (
                    action.started_at,
                    Duration::from_millis(action.duration_ms.into()),
                    action.intensity,
                )
            }),
            now,
            manual_intensity,
        );

        if applied_intensity != Some(target_intensity) {
            if let Some(output_device) = &device {
                match apply_queued_intensity(
                    &service,
                    output_device,
                    target_intensity,
                    generation,
                    manual_generation,
                )
                .await
                {
                    Ok(true) => applied_intensity = Some(target_intensity),
                    Ok(false) => {}
                    Err(error) => {
                        eprintln!("Buttplug action failed: {error}");
                        *service.last_error.lock().await = Some(error);
                    }
                }
            }
        }

        let next_deadline = active_actions
            .iter()
            .map(|action| action.started_at + Duration::from_millis(action.duration_ms.into()))
            .min();
        let message = if let Some(deadline) = next_deadline {
            tokio::select! {
                message = receiver.recv() => message,
                _ = tokio::time::sleep_until(deadline) => continue,
            }
        } else {
            receiver.recv().await
        };

        match message {
            Some(DeviceQueueMessage::Action(action)) => {
                if action.duration_ms == 0 || action.intensity == 0.0 {
                    service.queued_actions.fetch_sub(1, Ordering::SeqCst);
                } else {
                    device = Some(action.device.clone());
                    active_actions.push(action);
                }
            }
            Some(DeviceQueueMessage::Stop) => {
                service
                    .queued_actions
                    .fetch_sub(active_actions.len(), Ordering::SeqCst);
                active_actions.clear();
                if let Some(output_device) = &device {
                    match apply_queued_intensity(
                        &service,
                        output_device,
                        0.0,
                        generation,
                        manual_generation,
                    )
                    .await
                    {
                        Ok(true) => applied_intensity = Some(0.0),
                        Ok(false) => {}
                        Err(error) => {
                            eprintln!("Buttplug stop failed: {error}");
                            *service.last_error.lock().await = Some(error);
                        }
                    }
                }
            }
            None => return,
        }
    }
}

async fn apply_queued_intensity(
    service: &ButtplugService,
    device: &ButtplugClientDevice,
    intensity: f64,
    generation: u64,
    manual_generation: u64,
) -> Result<bool, String> {
    let index = device.index();
    let output_lock = service.device_output_lock(index).await;
    let _output = output_lock.lock().await;
    {
        let inner = service.inner.lock().await;
        if inner.generation != generation
            || inner
                .manual_action_generations
                .get(&index)
                .copied()
                .unwrap_or_default()
                != manual_generation
        {
            return Ok(false);
        }
    }

    if !device.connected() {
        return Err("L’appareil a été déconnecté avant l’action.".to_string());
    }
    if intensity <= 0.0 {
        device
            .stop()
            .await
            .map_err(|error| format!("Impossible d’arrêter la vibration : {error}"))?;
    } else {
        device
            .run_output(&ClientDeviceOutputCommand::Vibrate(
                ClientDeviceCommandValue::Percent(intensity / 100.0),
            ))
            .await
            .map_err(|error| format!("Impossible d’envoyer l’intensité : {error}"))?;
    }
    Ok(true)
}

fn effective_intensity(
    actions: impl Iterator<Item = (Instant, Duration, f64)>,
    now: Instant,
    manual_intensity: f64,
) -> f64 {
    actions
        .filter(|(started_at, duration, _)| *started_at <= now && *started_at + *duration > now)
        .map(|(_, _, intensity)| intensity)
        .reduce(f64::max)
        .unwrap_or(manual_intensity)
}

async fn create_embedded_client(
    virtual_devices: &[SimulatedDeviceConfigEntry],
) -> Result<ButtplugClient, String> {
    create_embedded_client_with_managers(virtual_devices, true).await
}

async fn create_embedded_client_with_managers(
    virtual_devices: &[SimulatedDeviceConfigEntry],
    include_hardware_managers: bool,
) -> Result<ButtplugClient, String> {
    let user_config = if virtual_devices.is_empty() {
        None
    } else {
        Some(
            serde_json::json!({
                "version": { "major": 1, "minor": 0 },
                "user_configs": { "simulated_devices": virtual_devices }
            })
            .to_string(),
        )
    };
    let mut config_builder = load_protocol_configs(&None, &user_config, true)
        .map_err(|error| format!("Impossible de charger la configuration Buttplug : {error}"))?;
    let device_config = config_builder
        .finish()
        .map_err(|error| format!("Impossible de charger la liste Buttplug : {error}"))?;

    let mut device_manager_builder = ServerDeviceManagerBuilder::new(device_config);
    device_manager_builder.add_simulated_devices_if_configured();
    if include_hardware_managers {
        device_manager_builder
            .comm_manager(BtlePlugCommunicationManagerBuilder::default())
            .comm_manager(SerialPortCommunicationManagerBuilder::default())
            .comm_manager(LovenseConnectServiceCommunicationManagerBuilder::default());
        #[cfg(any(target_os = "windows", target_os = "linux"))]
        device_manager_builder.comm_manager(LovenseHIDDongleCommunicationManagerBuilder::default());
    }

    let device_manager = device_manager_builder
        .finish()
        .map_err(|error| format!("Impossible de préparer Buttplug : {error}"))?;
    let mut server_builder = ButtplugServerBuilder::new(device_manager);
    server_builder.name(DEFAULT_CLIENT_NAME);
    let server = server_builder
        .finish()
        .map_err(|error| format!("Impossible de démarrer Buttplug : {error}"))?;

    let mut connector_builder = ButtplugInProcessClientConnectorBuilder::default();
    let connector = connector_builder.server(server).finish();
    let client = ButtplugClient::new(DEFAULT_CLIENT_NAME);
    client
        .connect(connector)
        .await
        .map_err(|error| format!("Connexion au Buttplug intégré impossible : {error}"))?;

    Ok(client)
}

async fn disconnect_client(client: &ButtplugClient) -> Result<(), String> {
    let stop_result = if client.connected() {
        client
            .stop_all_devices()
            .await
            .map_err(|error| format!("Impossible d’arrêter les appareils Buttplug : {error}"))
    } else {
        Ok(())
    };
    let disconnect_result = if client.connected() {
        client
            .disconnect()
            .await
            .map_err(|error| format!("Déconnexion de Buttplug impossible : {error}"))
    } else {
        Ok(())
    };

    stop_result.and(disconnect_result)
}

#[cfg(test)]
async fn process_queue<T, F, Fut>(mut receiver: mpsc::UnboundedReceiver<T>, mut process: F)
where
    T: Send + 'static,
    F: FnMut(T) -> Fut + Send + 'static,
    Fut: Future<Output = ()> + Send + 'static,
{
    while let Some(item) = receiver.recv().await {
        process(item).await;
    }
}

#[cfg(test)]
mod tests {
    use std::{
        sync::{Arc, Mutex},
        time::Duration,
    };

    use buttplug_core::message::OutputType;
    use buttplug_server_device_config::SimulatedDeviceConfigEntry;
    use tokio::{sync::oneshot, time::Instant};

    use super::{
        create_embedded_client, create_embedded_client_with_managers, effective_intensity,
        process_queue, ButtplugService,
    };

    #[tokio::test]
    async fn virtual_devices_are_loaded_and_saved_between_service_instances() {
        let data_dir =
            std::env::temp_dir().join(format!("lovelol-virtual-devices-{}", uuid::Uuid::new_v4()));
        let service =
            ButtplugService::new(data_dir.clone()).expect("virtual device settings should load");
        service
            .create_virtual_device("Saved Test Device")
            .await
            .expect("virtual device should be saved");
        drop(service);

        let restored_service =
            ButtplugService::new(data_dir.clone()).expect("saved virtual device should reload");
        let status = restored_service.status().await;
        assert_eq!(status.virtual_devices.len(), 1);
        assert_eq!(status.virtual_devices[0].name, "Saved Test Device");
        let saved_device_id = status.virtual_devices[0].id.clone();
        restored_service
            .remove_virtual_device(&saved_device_id)
            .await
            .expect("virtual device removal should be saved");
        drop(restored_service);

        let service_after_removal = ButtplugService::new(data_dir.clone())
            .expect("removed virtual device should stay removed");
        assert!(service_after_removal
            .status()
            .await
            .virtual_devices
            .is_empty());

        std::fs::remove_dir_all(data_dir).expect("temporary virtual device settings should delete");
    }

    #[test]
    fn overlapping_actions_keep_their_original_end_times_and_restore_manual_intensity() {
        let started_at = Instant::now();
        let actions = [
            (started_at, Duration::from_secs(1), 80.0),
            (
                started_at + Duration::from_millis(200),
                Duration::from_secs(1),
                50.0,
            ),
        ];

        assert_eq!(
            effective_intensity(
                actions.iter().copied(),
                started_at + Duration::from_secs(1),
                30.0,
            ),
            50.0
        );
        assert_eq!(
            effective_intensity(
                actions.iter().copied(),
                started_at + Duration::from_millis(1200),
                30.0,
            ),
            30.0
        );
    }

    #[tokio::test]
    async fn embedded_buttplug_client_connects_without_an_external_server() {
        let client = create_embedded_client(&[])
            .await
            .expect("embedded Buttplug server should start");

        assert!(client.connected());
        client
            .disconnect()
            .await
            .expect("embedded Buttplug client should disconnect");
    }

    #[tokio::test]
    async fn virtual_vibration_device_is_discovered_by_the_embedded_server() {
        let virtual_device =
            SimulatedDeviceConfigEntry::new("simulated-1vibe", Some("Test Device".to_string()));
        let client = create_embedded_client_with_managers(&[virtual_device], false)
            .await
            .expect("embedded Buttplug server should start with a virtual device");

        client
            .start_scanning()
            .await
            .expect("virtual device scan should start");
        for _ in 0..20 {
            if !client.devices().is_empty() {
                break;
            }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }

        assert!(client
            .devices()
            .values()
            .any(|device| device.output_available(OutputType::Vibrate)));
        client
            .disconnect()
            .await
            .expect("embedded Buttplug client should disconnect");
    }

    #[tokio::test]
    async fn game_actions_are_queued_only_for_devices_enabled_to_receive_events() {
        let virtual_device =
            SimulatedDeviceConfigEntry::new("simulated-1vibe", Some("Event Device".to_string()));
        let client = create_embedded_client_with_managers(&[virtual_device], false)
            .await
            .expect("embedded Buttplug server should start with a virtual device");
        client
            .start_scanning()
            .await
            .expect("virtual device scan should start");
        for _ in 0..20 {
            if !client.devices().is_empty() {
                break;
            }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }

        let device_index = client
            .devices()
            .keys()
            .next()
            .copied()
            .expect("virtual device should be discovered");
        let (service, mut queued_actions) = ButtplugService::new_for_test();
        service.inner.lock().await.client = Some(Arc::new(client));

        assert!(
            !service
                .status()
                .await
                .devices
                .iter()
                .find(|device| device.index == device_index)
                .expect("virtual device should be listed")
                .receives_events
        );

        service
            .set_device_receives_events(device_index, true)
            .await
            .expect("device events should be enabled");
        service
            .enqueue_action(67.0, 500.0)
            .await
            .expect("action should be queued");
        let action = queued_actions
            .try_recv()
            .expect("enabled device should receive an action");
        assert_eq!(action.device.index(), device_index);
        assert_eq!(action.intensity, 67.0);
        assert_eq!(action.duration_ms, 500);

        service
            .set_device_receives_events(device_index, false)
            .await
            .expect("device events should be disabled");
        service
            .enqueue_action(45.0, 500.0)
            .await
            .expect("disabled device should be ignored");
        assert!(queued_actions.try_recv().is_err());
        service
            .set_device_intensity(device_index, 34.0)
            .await
            .expect("manual intensity should reach the device while event reception is disabled");
        assert!(queued_actions.try_recv().is_err());

        service
            .set_device_intensity(device_index, 0.0)
            .await
            .expect("zero intensity should stop the device");
        assert!(queued_actions.try_recv().is_err());
        assert_eq!(service.manual_generation(device_index).await, 2);
        service
            .disconnect()
            .await
            .expect("embedded Buttplug client should disconnect");
    }

    #[tokio::test(flavor = "current_thread")]
    async fn actions_run_in_fifo_order_and_wait_for_previous_action() {
        let (sender, receiver) = tokio::sync::mpsc::unbounded_channel();
        let (started_sender, started_receiver) = oneshot::channel();
        let (release_sender, release_receiver) = oneshot::channel();
        let seen = Arc::new(Mutex::new(Vec::new()));
        let worker_seen = Arc::clone(&seen);
        let mut started_sender = Some(started_sender);
        let mut release_receiver = Some(release_receiver);

        let worker = tokio::spawn(process_queue(receiver, move |item| {
            let seen = Arc::clone(&worker_seen);
            let started_sender = if item == 1 {
                started_sender.take()
            } else {
                None
            };
            let release_receiver = if item == 1 {
                release_receiver.take()
            } else {
                None
            };
            async move {
                if let Some(started_sender) = started_sender {
                    let _ = started_sender.send(());
                    let _ = release_receiver
                        .expect("first action has a release signal")
                        .await;
                }
                seen.lock()
                    .expect("test event list is not poisoned")
                    .push(item);
            }
        }));

        sender.send(1).expect("queue accepts the first action");
        sender.send(2).expect("queue accepts the second action");
        started_receiver.await.expect("first action starts");
        assert!(seen
            .lock()
            .expect("test event list is not poisoned")
            .is_empty());

        release_sender.send(()).expect("first action is released");
        drop(sender);
        worker.await.expect("queue worker completes");

        assert_eq!(
            *seen.lock().expect("test event list is not poisoned"),
            vec![1, 2]
        );
    }
}
