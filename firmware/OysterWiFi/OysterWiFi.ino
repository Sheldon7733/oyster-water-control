// OYSTER Wi-Fi controller. Classic ESP32, Arduino-ESP32 2.0.17, NimBLE-Arduino 2.3.6,
// ArduinoJson 6.21.5, ThingPulse ESP8266 and ESP32 OLED driver 4.6.1.
#include <Wire.h>
#include "SH1106Wire.h"
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <NimBLEDevice.h>
#include <time.h>
#include <freertos/FreeRTOS.h>
#include <freertos/queue.h>
#include <ArduinoJson.h>


// ============================================================
// OYSTER APP CONNECTIVITY (added; existing process logic retained)
// ============================================================

static const char* BLE_DEVICE_NAME = "OYSTER-ESP32";
static const char* BLE_SERVICE_UUID = "6f797374-6572-4000-8000-00000000a001";
static const char* BLE_INFO_UUID    = "6f797374-6572-4000-8000-00000000a002";
static const char* BLE_WIFI_UUID    = "6f797374-6572-4000-8000-00000000a003";
static const char* BLE_STATUS_UUID  = "6f797374-6572-4000-8000-00000000a004";
static const char* BLE_COMMAND_UUID = "6f797374-6572-4000-8000-00000000a005";

// ============================================================
// CLOUD REMOTE CONTROL CONFIGURATION
// Configure these only after deploying the matching authenticated
// device API. Keep the device token private to this ESP32.
// Do NOT put a Supabase service-role key in firmware or app code.
// ============================================================
static String OYSTER_DEVICE_ID = "";       // Supplied securely during app registration
static String OYSTER_DEVICE_TOKEN = "";    // Per-device secret; stored in ESP32 NVS
static const char* OYSTER_CLOUD_BASE_URL = "https://puxbbdjwlnnxuniwnzjr.supabase.co/functions/v1/oyster-device";
// Multiple public roots are included to support the public TLS chains commonly
// used for Supabase-hosted endpoints. TLS certificate and hostname verification
// remain enabled; never replace this with setInsecure().
static const char* OYSTER_ROOT_CA = R"OYSTERCA(
-----BEGIN CERTIFICATE-----
MIIFVzCCAz+gAwIBAgINAgPlk28xsBNJiGuiFzANBgkqhkiG9w0BAQwFADBHMQsw
CQYDVQQGEwJVUzEiMCAGA1UEChMZR29vZ2xlIFRydXN0IFNlcnZpY2VzIExMQzEU
MBIGA1UEAxMLR1RTIFJvb3QgUjEwHhcNMTYwNjIyMDAwMDAwWhcNMzYwNjIyMDAw
MDAwWjBHMQswCQYDVQQGEwJVUzEiMCAGA1UEChMZR29vZ2xlIFRydXN0IFNlcnZp
Y2VzIExMQzEUMBIGA1UEAxMLR1RTIFJvb3QgUjEwggIiMA0GCSqGSIb3DQEBAQUA
A4ICDwAwggIKAoICAQC2EQKLHuOhd5s73L+UPreVp0A8of2C+X0yBoJx9vaMf/vo
27xqLpeXo4xL+Sv2sfnOhB2x+cWX3u+58qPpvBKJXqeqUqv4IyfLpLGcY9vXmX7w
Cl7raKb0xlpHDU0QM+NOsROjyBhsS+z8CZDfnWQpJSMHobTSPS5g4M/SCYe7zUjw
TcLCeoiKu7rPWRnWr4+wB7CeMfGCwcDfLqZtbBkOtdh+JhpFAz2weaSUKK0Pfybl
qAj+lug8aJRT7oM6iCsVlgmy4HqMLnXWnOunVmSPlk9orj2XwoSPwLxAwAtcvfaH
szVsrBhQf4TgTM2S0yDpM7xSma8ytSmzJSq0SPly4cpk9+aCEI3oncKKiPo4Zor8
Y/kB+Xj9e1x3+naH+uzfsQ55lVe0vSbv1gHR6xYKu44LtcXFilWr06zqkUspzBmk
MiVOKvFlRNACzqrOSbTqn3yDsEB750Orp2yjj32JgfpMpf/VjsPOS+C12LOORc92
wO1AK/1TD7Cn1TsNsYqiA94xrcx36m97PtbfkSIS5r762DL8EGMUUXLeXdYWk70p
aDPvOmbsB4om3xPXV2V4J95eSRQAogB/mqghtqmxlbCluQ0WEdrHbEg8QOB+DVrN
VjzRlwW5y0vtOUucxD/SVRNuJLDWcfr0wbrM7Rv1/oFB2ACYPTrIrnqYNxgFlQID
AQABo0IwQDAOBgNVHQ8BAf8EBAMCAYYwDwYDVR0TAQH/BAUwAwEB/zAdBgNVHQ4E
FgQU5K8rJnEaK0gnhS9SZizv8IkTcT4wDQYJKoZIhvcNAQEMBQADggIBAJ+qQibb
C5u+/x6Wki4+omVKapi6Ist9wTrYggoGxval3sBOh2Z5ofmmWJyq+bXmYOfg6LEe
QkEzCzc9zolwFcq1JKjPa7XSQCGYzyI0zzvFIoTgxQ6KfF2I5DUkzps+GlQebtuy
h6f88/qBVRRiClmpIgUxPoLW7ttXNLwzldMXG+gnoot7TiYaelpkttGsN/H9oPM4
7HLwEXWdyzRSjeZ2axfG34arJ45JK3VmgRAhpuo+9K4l/3wV3s6MJT/KYnAK9y8J
ZgfIPxz88NtFMN9iiMG1D53Dn0reWVlHxYciNuaCp+0KueIHoI17eko8cdLiA6Ef
MgfdG+RCzgwARWGAtQsgWSl4vflVy2PFPEz0tv/bal8xa5meLMFrUKTX5hgUvYU/
Z6tGn6D/Qqc6f1zLXbBwHSs09dR2CQzreExZBfMzQsNhFRAbd03OIozUhfJFfbdT
6u9AWpQKXCBfTkBdYiJ23//OYb2MI3jSNwLgjt7RETeJ9r/tSQdirpLsQBqvFAnZ
0E6yove+7u7Y/9waLd64NnHi/Hm3lCXRSHNboTXns5lndcEZOitHTtNCjv0xyBZm
2tIMPNuzjsmhDYAPexZ3FL//2wmUspO8IFgV6dtxQ/PeEMMA3KgqlbbC1j+Qa3bb
bP6MvPJwNQzcmRk13NfIRmPVNnGuV/u3gm3c
-----END CERTIFICATE-----
-----BEGIN CERTIFICATE-----
MIICCTCCAY6gAwIBAgINAgPlwGjvYxqccpBQUjAKBggqhkjOPQQDAzBHMQswCQYD
VQQGEwJVUzEiMCAGA1UEChMZR29vZ2xlIFRydXN0IFNlcnZpY2VzIExMQzEUMBIG
A1UEAxMLR1RTIFJvb3QgUjQwHhcNMTYwNjIyMDAwMDAwWhcNMzYwNjIyMDAwMDAw
WjBHMQswCQYDVQQGEwJVUzEiMCAGA1UEChMZR29vZ2xlIFRydXN0IFNlcnZpY2Vz
IExMQzEUMBIGA1UEAxMLR1RTIFJvb3QgUjQwdjAQBgcqhkjOPQIBBgUrgQQAIgNi
AATzdHOnaItgrkO4NcWBMHtLSZ37wWHO5t5GvWvVYRg1rkDdc/eJkTBa6zzuhXyi
QHY7qca4R9gq55KRanPpsXI5nymfopjTX15YhmUPoYRlBtHci8nHc8iMai/lxKvR
HYqjQjBAMA4GA1UdDwEB/wQEAwIBhjAPBgNVHRMBAf8EBTADAQH/MB0GA1UdDgQW
BBSATNbrdP9JNqPV2Py1PsVq8JQdjDAKBggqhkjOPQQDAwNpADBmAjEA6ED/g94D
9J+uHXqnLrmvT/aDHQ4thQEd0dlq7A/Cr8deVl5c1RxYIigL9zC2L7F8AjEA8GE8
p/SgguMh1YQdc4acLa/KNJvxn7kjNuK8YAOdgLOaVsjh4rsUecrNIdSUtUlD
-----END CERTIFICATE-----
-----BEGIN CERTIFICATE-----
MIIFazCCA1OgAwIBAgIRAIIQz7DSQONZRGPgu2OCiwAwDQYJKoZIhvcNAQELBQAw
TzELMAkGA1UEBhMCVVMxKTAnBgNVBAoTIEludGVybmV0IFNlY3VyaXR5IFJlc2Vh
cmNoIEdyb3VwMRUwEwYDVQQDEwxJU1JHIFJvb3QgWDEwHhcNMTUwNjA0MTEwNDM4
WhcNMzUwNjA0MTEwNDM4WjBPMQswCQYDVQQGEwJVUzEpMCcGA1UEChMgSW50ZXJu
ZXQgU2VjdXJpdHkgUmVzZWFyY2ggR3JvdXAxFTATBgNVBAMTDElTUkcgUm9vdCBY
MTCCAiIwDQYJKoZIhvcNAQEBBQADggIPADCCAgoCggIBAK3oJHP0FDfzm54rVygc
h77ct984kIxuPOZXoHj3dcKi/vVqbvYATyjb3miGbESTtrFj/RQSa78f0uoxmyF+
0TM8ukj13Xnfs7j/EvEhmkvBioZxaUpmZmyPfjxwv60pIgbz5MDmgK7iS4+3mX6U
A5/TR5d8mUgjU+g4rk8Kb4Mu0UlXjIB0ttov0DiNewNwIRt18jA8+o+u3dpjq+sW
T8KOEUt+zwvo/7V3LvSye0rgTBIlDHCNAymg4VMk7BPZ7hm/ELNKjD+Jo2FR3qyH
B5T0Y3HsLuJvW5iB4YlcNHlsdu87kGJ55tukmi8mxdAQ4Q7e2RCOFvu396j3x+UC
B5iPNgiV5+I3lg02dZ77DnKxHZu8A/lJBdiB3QW0KtZB6awBdpUKD9jf1b0SHzUv
KBds0pjBqAlkd25HN7rOrFleaJ1/ctaJxQZBKT5ZPt0m9STJEadao0xAH0ahmbWn
OlFuhjuefXKnEgV4We0+UXgVCwOPjdAvBbI+e0ocS3MFEvzG6uBQE3xDk3SzynTn
jh8BCNAw1FtxNrQHusEwMFxIt4I7mKZ9YIqioymCzLq9gwQbooMDQaHWBfEbwrbw
qHyGO0aoSCqI3Haadr8faqU9GY/rOPNk3sgrDQoo//fb4hVC1CLQJ13hef4Y53CI
rU7m2Ys6xt0nUW7/vGT1M0NPAgMBAAGjQjBAMA4GA1UdDwEB/wQEAwIBBjAPBgNV
HRMBAf8EBTADAQH/MB0GA1UdDgQWBBR5tFnme7bl5AFzgAiIyBpY9umbbjANBgkq
hkiG9w0BAQsFAAOCAgEAVR9YqbyyqFDQDLHYGmkgJykIrGF1XIpu+ILlaS/V9lZL
ubhzEFnTIZd+50xx+7LSYK05qAvqFyFWhfFQDlnrzuBZ6brJFe+GnY+EgPbk6ZGQ
3BebYhtF8GaV0nxvwuo77x/Py9auJ/GpsMiu/X1+mvoiBOv/2X/qkSsisRcOj/KK
NFtY2PwByVS5uCbMiogziUwthDyC3+6WVwW6LLv3xLfHTjuCvjHIInNzktHCgKQ5
ORAzI4JMPJ+GslWYHb4phowim57iaztXOoJwTdwJx4nLCgdNbOhdjsnvzqvHu7Ur
TkXWStAmzOVyyghqpZXjFaH3pO3JLF+l+/+sKAIuvtd7u+Nxe5AW0wdeRlN8NwdC
jNPElpzVmbUq4JUagEiuTDkHzsxHpFKVK7q4+63SM1N95R1NbdWhscdCb+ZAJzVc
oyi3B43njTOQ5yOf+1CceWxG1bQVs5ZufpsMljq4Ui0/1lvh+wjChP4kqKOJ2qxq
4RgqsahDYVvTH9w7jXbyLeiNdd8XM2w9U/t7y0Ff/9yi0GE44Za4rF2LN9d11TPA
mRGunUHBcnWEvgJBQl9nJEiU0Zsnvgc/ubhPgXRR4Xq37Z0j4r7g1SgEEzwxA57d
emyPxgcYxn/eR44/KJ4EBs+lVDR3veyJm+kXQ99b21/+jh5Xos1AnX5iItreGCc=
-----END CERTIFICATE-----
-----BEGIN CERTIFICATE-----
MIIDQTCCAimgAwIBAgITBmyfz5m/jAo54vB4ikPmljZbyjANBgkqhkiG9w0BAQsF
ADA5MQswCQYDVQQGEwJVUzEPMA0GA1UEChMGQW1hem9uMRkwFwYDVQQDExBBbWF6
b24gUm9vdCBDQSAxMB4XDTE1MDUyNjAwMDAwMFoXDTM4MDExNzAwMDAwMFowOTEL
MAkGA1UEBhMCVVMxDzANBgNVBAoTBkFtYXpvbjEZMBcGA1UEAxMQQW1hem9uIFJv
b3QgQ0EgMTCCASIwDQYJKoZIhvcNAQEBBQADggEPADCCAQoCggEBALJ4gHHKeNXj
ca9HgFB0fW7Y14h29Jlo91ghYPl0hAEvrAIthtOgQ3pOsqTQNroBvo3bSMgHFzZM
9O6II8c+6zf1tRn4SWiw3te5djgdYZ6k/oI2peVKVuRF4fn9tBb6dNqcmzU5L/qw
IFAGbHrQgLKm+a/sRxmPUDgH3KKHOVj4utWp+UhnMJbulHheb4mjUcAwhmahRWa6
VOujw5H5SNz/0egwLX0tdHA114gk957EWW67c4cX8jJGKLhD+rcdqsq08p8kDi1L
93FcXmn/6pUCyziKrlA4b9v7LWIbxcceVOF34GfID5yHI9Y/QCB/IIDEgEw+OyQm
jgSubJrIqg0CAwEAAaNCMEAwDwYDVR0TAQH/BAUwAwEB/zAOBgNVHQ8BAf8EBAMC
AYYwHQYDVR0OBBYEFIQYzIU07LwMlJQuCFmcx7IQTgoIMA0GCSqGSIb3DQEBCwUA
A4IBAQCY8jdaQZChGsV2USggNiMOruYou6r4lK5IpDB/G/wkjUu0yKGX9rbxenDI
U5PMCCjjmCXPI6T53iHTfIUJrU6adTrCC2qJeHZERxhlbI1Bjjt/msv0tadQ1wUs
N+gDS63pYaACbvXy8MWy7Vu33PqUXHeeE6V/Uq2V8viTO96LXFvKWlJbYK8U90vv
o/ufQJVtMVT8QtPHRh8jrdkPSHCa2XV4cdFyQzR1bldZwgJcJmApzyMZFo6IQ6XU
5MsI+yMRQ+hDKXJioaldXgjUkK642M4UwtBV8ob2xJNDd2ZhwLnoQdeXeGADbkpy
rqXRfboQnoZsG4q5WTP468SQvvG5
-----END CERTIFICATE-----
-----BEGIN CERTIFICATE-----
MIIDjjCCAnagAwIBAgIQAzrx5qcRqaC7KGSxHQn65TANBgkqhkiG9w0BAQsFADBh
MQswCQYDVQQGEwJVUzEVMBMGA1UEChMMRGlnaUNlcnQgSW5jMRkwFwYDVQQLExB3
d3cuZGlnaWNlcnQuY29tMSAwHgYDVQQDExdEaWdpQ2VydCBHbG9iYWwgUm9vdCBH
MjAeFw0xMzA4MDExMjAwMDBaFw0zODAxMTUxMjAwMDBaMGExCzAJBgNVBAYTAlVT
MRUwEwYDVQQKEwxEaWdpQ2VydCBJbmMxGTAXBgNVBAsTEHd3dy5kaWdpY2VydC5j
b20xIDAeBgNVBAMTF0RpZ2lDZXJ0IEdsb2JhbCBSb290IEcyMIIBIjANBgkqhkiG
9w0BAQEFAAOCAQ8AMIIBCgKCAQEAuzfNNNx7a8myaJCtSnX/RrohCgiN9RlUyfuI
2/Ou8jqJkTx65qsGGmvPrC3oXgkkRLpimn7Wo6h+4FR1IAWsULecYxpsMNzaHxmx
1x7e/dfgy5SDN67sH0NO3Xss0r0upS/kqbitOtSZpLYl6ZtrAGCSYP9PIUkY92eQ
q2EGnI/yuum06ZIya7XzV+hdG82MHauVBJVJ8zUtluNJbd134/tJS7SsVQepj5Wz
tCO7TG1F8PapspUwtP1MVYwnSlcUfIKdzXOS0xZKBgyMUNGPHgm+F6HmIcr9g+UQ
vIOlCsRnKPZzFBQ9RnbDhxSJITRNrw9FDKZJobq7nMWxM4MphQIDAQABo0IwQDAP
BgNVHRMBAf8EBTADAQH/MA4GA1UdDwEB/wQEAwIBhjAdBgNVHQ4EFgQUTiJUIBiV
5uNu5g/6+rkS7QYXjzkwDQYJKoZIhvcNAQELBQADggEBAGBnKJRvDkhj6zHd6mcY
1Yl9PMWLSn/pvtsrF9+wX3N3KjITOYFnQoQj8kVnNeyIv/iPsGEMNKSuIEyExtv4
NeF22d+mQrvHRAiGfzZ0JFrabA0UWTW98kndth/Jsw1HKj2ZL7tcu7XUIOGZX1NG
Fdtom/DzMNU+MeKNhJ7jitralj41E6Vf8PlwUHBHQRFXGU7Aj64GxJUTFy8bJZ91
8rGOmaFvE7FBcf6IKshPECBV1/MUReXgRPTqh5Uykw7+U0b6LJ3/iyK5S9kJRaTe
pLiaWN0bfVKfjllDiIGknibVb63dDcY3fe0Dkhvld1927jyNxF1WW6LZZm6zNTfl
MrY=
-----END CERTIFICATE-----
)OYSTERCA";
static String oysterHardwareId = "";

static const char* FIRMWARE_VERSION = "1.2.0-wifi";
static const uint32_t TELEMETRY_MS = 5000;
static const uint32_t POLL_MS = 1000;

// Queue items are fixed-size values; the loop owns all plant I/O and NVS writes.
struct SavedNetwork { char ssid[33]; char password[64]; };
struct BleWrite { char value[260]; };
struct CloudIdentity { uint32_t generation; char id[65]; char token[257]; };
struct Report { uint32_t generation; char json[896]; };
struct RemoteCommand {
  uint32_t generation;
  char id[37];
  char name[12];
  char output[24];
  bool on;
  bool validOutput;
  bool eoEnabled;
  time_t expires;
  time_t created;
};
struct Receipt { char id[37]; bool accepted; };
QueueHandle_t provisioningWrites, localCommands, urgentLocal, identities, reports, remoteCommands, receipts;
NimBLEServer* oysterServer = nullptr;
uint32_t identityGeneration = 0;
uint32_t lastReportAt = 0;
bool reportDue = true;
time_t localStopAt = 0;
// A remote manual session must not leave outputs energized indefinitely.
static const uint32_t REMOTE_SERVICE_LIMIT_MS = 120000;
bool remoteManualActive = false;
uint32_t remoteManualAt = 0;
void cloudWorker(void*);
void serviceConnectivity();
void publishIdentity();
void applyProvisioning(String payload);
void queueReport();
void noteLocalStop();

Preferences oysterPrefs;
NimBLECharacteristic* oysterStatusCharacteristic = nullptr;

NimBLECharacteristic* oysterCommandCharacteristic = nullptr;
unsigned long lastWifiAttempt = 0;
unsigned long lastAppStatus = 0;
String savedSSID;
String savedPassword;
String pendingSSID;
String pendingPassword;
bool wifiProvisionRequested = false;
bool wifiConnecting = false;
unsigned long wifiConnectStarted = 0;


String makeOysterHardwareId();
void loadCloudCredentials();
void startOysterBLE();
void connectSavedWiFi();
void maintainWiFi();
void setOysterWifiStatus(const char* wifiState, const char* reason);
void publishAppStatus();
void handleAppCommand(String command);
String currentSystemStateName();

class OysterWiFiCallbacks : public NimBLECharacteristicCallbacks {
  void onWrite(NimBLECharacteristic* characteristic, NimBLEConnInfo&) override {
    BleWrite msg{};
    const auto value = characteristic->getValue();
    if (!value.size() || value.size() >= sizeof(msg.value)) return;
    memcpy(msg.value, value.data(), value.size());
    if (xQueueSend(provisioningWrites, &msg, 0) != pdPASS)
      Serial.println("Provisioning queue busy; retry setup.");
  }
};

class OysterCommandCallbacks : public NimBLECharacteristicCallbacks {
  void onWrite(NimBLECharacteristic* characteristic, NimBLEConnInfo&) override {
    const auto value = characteristic->getValue();
    if (!value.size() || value.size() >= 32) return;
    char msg[32]{};
    memcpy(msg, value.data(), value.size());
    String command(msg);
    command.trim();
    command.toUpperCase();
    command.toCharArray(msg, sizeof(msg));
    if (command == "STOP" || command == "ALL_OFF") {
      xQueueReset(localCommands);
      xQueueOverwrite(urgentLocal, &msg);
    } else if (xQueueSend(localCommands, &msg, 0) != pdPASS) {
      Serial.println("Local command queue busy.");
    }
  }
};

void applyProvisioning(String payload) {
  payload.trim();

  if (!payload.length()) {
    Serial.println("BLE Wi-Fi payload is empty.");
    return;
  }

  // This characteristic accepts either Wi-Fi credentials or the per-device
  // cloud credentials returned by the authenticated app registration flow.
  DynamicJsonDocument doc(768);
  DeserializationError error = deserializeJson(doc, payload);
  if (error) {
    Serial.printf("BLE Wi-Fi JSON parse failed: %s\n", error.c_str());
    setOysterWifiStatus("failed", "invalid_json");
    return;
  }

  String newCloudId = doc["cloud_device_id"] | "";
  if (!newCloudId.length()) newCloudId = doc["cloudDeviceId"] | "";
  if (!newCloudId.length()) newCloudId = doc["device_id"] | "";
  String newCloudToken = doc["cloud_device_token"] | "";
  if (!newCloudToken.length()) newCloudToken = doc["cloudDeviceToken"] | "";
  if (!newCloudToken.length()) newCloudToken = doc["device_token"] | "";

  if (newCloudId.length() || newCloudToken.length()) {
    if (newCloudId.length() != 36 || newCloudToken.length() < 32 || newCloudToken.length() > 256) {
      Serial.println("Cloud credentials rejected: invalid lengths.");
      setOysterWifiStatus("failed", "invalid_cloud_credentials");
      return;
    }
    // Write the pair atomically in a single NVS blob. Legacy keys are read on upgrade.
    CloudIdentity stored{};
    newCloudId.toCharArray(stored.id, sizeof(stored.id));
    newCloudToken.toCharArray(stored.token, sizeof(stored.token));
    if (!oysterPrefs.begin("oyster-cloud", false)) {
      setOysterWifiStatus("failed", "cloud_storage_failed");
      return;
    }
    const size_t saved = oysterPrefs.putBytes("identity", &stored, sizeof(stored));
    oysterPrefs.end();
    if (saved != sizeof(stored)) {
      setOysterWifiStatus("failed", "cloud_storage_failed");
      return;
    }
    OYSTER_DEVICE_ID = newCloudId;
    OYSTER_DEVICE_TOKEN = newCloudToken;
    publishIdentity();
    Serial.println("Cloud device credentials securely saved in ESP32 NVS.");
    setOysterWifiStatus(WiFi.status() == WL_CONNECTED ? "connected" : "disconnected", "cloud_credentials_saved");
    return;
  }

  String newSSID = doc["ssid"] | "";
  String newPassword = doc["password"] | "";
  if (!newSSID.length() || newSSID.length() > 32 || newPassword.length() > 63) {
    Serial.println("BLE Wi-Fi credentials invalid (SSID/password length).");
    setOysterWifiStatus("failed", "invalid_credentials");
    return;
  }

  // The main loop
  // connects asynchronously and keeps BLE status available.
  pendingSSID = newSSID;
  pendingPassword = newPassword;
  wifiProvisionRequested = true;
  Serial.printf("Received Wi-Fi credentials for SSID: %s\n", newSSID.c_str());
  setOysterWifiStatus("connecting", "");
}

// ============================================================
// OLED
// ============================================================

#define OLED_SDA 21
#define OLED_SCL 22

SH1106Wire display(
  0x3C,
  OLED_SDA,
  OLED_SCL
);


// ============================================================
// USER BUTTONS
// ============================================================

#define START_BUTTON 13
#define STOP_BUTTON  14
#define CLEAN_BUTTON 27


// ============================================================
// PROCESS OUTPUTS
// ============================================================

#define EC_PUMP_PIN   18
#define EC_SMPS_PIN   19
#define DOSING_PIN    23
#define EO_SMPS_PIN   25


// ============================================================
// CLEANING OUTPUTS
// ============================================================

#define CLEAN_PUMP_PIN   26
#define WATER_VALVE_PIN  32
#define DRAIN_VALVES_PIN 33   // R7 / drain valves

#define POLY_LOW_FLOAT_PIN 34
#define OVERFLOW_FLOAT_PIN 35

#define BUZZER_PIN 4


// ============================================================
// UART TO ARDUINO SERVICE CONTROLLER
// ============================================================

#define SERVICE_RX 16
#define SERVICE_TX 17

#define SERVICE_BAUD 9600


// ============================================================
// RELAY LOGIC
// ============================================================
// Your relay board is ACTIVE LOW.
//
// LOW  = RELAY ON
// HIGH = RELAY OFF
// ============================================================

#define RELAY_ON  LOW
#define RELAY_OFF HIGH


// ============================================================
// START TIMING
// ============================================================

const unsigned long EC_PUMP_TO_SMPS_DELAY = 2000;
const unsigned long SMPS_TO_DOSING_DELAY = 2000;
const unsigned long DOSING_TO_EO_DELAY = 2000;


// ============================================================
// STOP TIMING
// ============================================================

// STOP SEQUENCE TIMINGS - change these later as required
const unsigned long STOP_DOSING_TO_EO_DELAY = 1000;
const unsigned long STOP_EO_TO_EC_SMPS_DELAY = 1000;
const unsigned long STOP_EC_SMPS_TO_PUMP_DELAY = 1000;


// ============================================================
// CLEANING TEST TIMING
// ============================================================

// CLEANING SEQUENCE TIMINGS - change these later as required
const unsigned long CLEAN_WATER_VALVE_TO_PUMP_DELAY = 1000;
const unsigned long CLEAN_PUMP_RUN_TIME = 5000;
const unsigned long CLEAN_PUMP_TO_DRAIN_DELAY = 1000;
const unsigned long CLEAN_DRAIN_TIME = 5000;
const unsigned long CLEAN_DRAIN_TO_WATER_OFF_DELAY = 1000;


// ============================================================
// SYSTEM STATES
// ============================================================

enum SystemState
{
  STOPPED,

  STARTING_PUMP,
  STARTING_SMPS,
  STARTING_DOSING,

  RUNNING,

  STOPPING_DOSING,
  STOPPING_EO,
  STOPPING_SMPS,

  CLEAN_START,
  CLEAN_WATER_RUNNING,
  CLEAN_PUMP_RUNNING,
  CLEAN_DRAINING,
  CLEAN_DRAIN_OFF_WAIT,
  CLEAN_COMPLETE
};

SystemState systemState = STOPPED;


// ============================================================
// TIMERS
// ============================================================

unsigned long stepStartTime = 0;
unsigned long systemStartTime = 0;


// ============================================================
// BUTTON MEMORY
// ============================================================

bool previousStart = HIGH;
bool previousStop = HIGH;
bool previousClean = HIGH;


// ============================================================
// SERVICE MODE
// ============================================================

bool serviceMode = false;


// ============================================================
// OLED ANIMATION
// ============================================================

unsigned long lastBarUpdate = 0;
int barPosition = 0;
bool barDirection = true;

unsigned long lastPulse = 0;
bool pulseState = false;

bool polyLow = false;
bool overflowActive = false;

unsigned long lastBuzzerTime = 0;
bool buzzerState = false;

const unsigned long POLY_BEEP_INTERVAL = 2000;
const unsigned long OVERFLOW_BEEP_INTERVAL = 500;
const unsigned long BUZZER_ON_TIME = 150;


// ============================================================
// FUNCTION DECLARATIONS
// ============================================================

void checkButtons();

void readLevelSensors();
void updateBuzzer();
void drawAlertMessage(int y);

void startSystem();
void stopSystem();
void startCleaning();

void updateStartSequence();
void updateStopSequence();
void updateCleaningSequence();

void checkServiceUART();
void processServiceCommand(String command);

void allOutputsOff();
void resetCleaningOutputs();

void updateOLED();

void updateStoppedDisplay();
void updateStartingDisplay();
void updateRunningDisplay();
void updateStoppingDisplay();
void updateCleaningDisplay();
void updateCleaningCompleteDisplay();
void updateServiceDisplay();


// ============================================================
// SETUP
// ============================================================

void setup()
{
  // ----------------------------------------------------------
  // USB SERIAL
  // ----------------------------------------------------------

  Serial.begin(115200);

  oysterHardwareId = makeOysterHardwareId();
  loadCloudCredentials();
  Serial.println("OYSTER hardware ID: " + oysterHardwareId);




  // ----------------------------------------------------------
  // ARDUINO SERVICE UART
  // ----------------------------------------------------------

  Serial2.begin(
    SERVICE_BAUD,
    SERIAL_8N1,
    SERVICE_RX,
    SERVICE_TX
  );


  // ----------------------------------------------------------
  // BUTTONS
  // ----------------------------------------------------------

  pinMode(
    START_BUTTON,
    INPUT_PULLUP
  );

  pinMode(
    STOP_BUTTON,
    INPUT_PULLUP
  );

  pinMode(
    CLEAN_BUTTON,
    INPUT_PULLUP
  );


  // ----------------------------------------------------------
  // PROCESS OUTPUTS
  // ----------------------------------------------------------

  pinMode(
    EC_PUMP_PIN,
    OUTPUT
  );

  pinMode(
    EC_SMPS_PIN,
    OUTPUT
  );

  pinMode(
    DOSING_PIN,
    OUTPUT
  );

  pinMode(
    EO_SMPS_PIN,
    OUTPUT
  );


  // ----------------------------------------------------------
  // CLEANING OUTPUTS
  // ----------------------------------------------------------

  pinMode(
    CLEAN_PUMP_PIN,
    OUTPUT
  );

  pinMode(
    WATER_VALVE_PIN,
    OUTPUT
  );

  pinMode(
    DRAIN_VALVES_PIN,
    OUTPUT
  );


  // ----------------------------------------------------------
  // LEVEL SENSORS
  // GPIO34 and GPIO35 are input-only.
  // Use external 10k pull-up from each pin to 3.3V.
  // Float switch connects from GPIO to GND.
  // ----------------------------------------------------------

  pinMode(
    POLY_LOW_FLOAT_PIN,
    INPUT
  );

  pinMode(
    OVERFLOW_FLOAT_PIN,
    INPUT
  );


  // ----------------------------------------------------------
  // BUZZER
  // ----------------------------------------------------------

  pinMode(
    BUZZER_PIN,
    OUTPUT
  );

  digitalWrite(
    BUZZER_PIN,
    LOW
  );


  // ----------------------------------------------------------
  // SAFETY:
  // EVERYTHING OFF
  // ----------------------------------------------------------

  allOutputsOff();


  // ----------------------------------------------------------
  // OLED
  // ----------------------------------------------------------

  display.init();

  display.flipScreenVertically();

  display.setFont(
    ArialMT_Plain_10
  );


  // ----------------------------------------------------------
  // INITIAL DISPLAY
  // ----------------------------------------------------------

  provisioningWrites = xQueueCreate(3, sizeof(BleWrite));
  localCommands = xQueueCreate(4, 32);
  urgentLocal = xQueueCreate(1, 32);
  identities = xQueueCreate(1, sizeof(CloudIdentity));
  reports = xQueueCreate(1, sizeof(Report));
  remoteCommands = xQueueCreate(1, sizeof(RemoteCommand));
  receipts = xQueueCreate(1, sizeof(Receipt));
  if (localCommands && urgentLocal && provisioningWrites) startOysterBLE();
  connectSavedWiFi();
  configTime(0, 0, "pool.ntp.org", "time.google.com");
  if (identities && reports && remoteCommands && receipts) {
    publishIdentity();
    if (xTaskCreate(cloudWorker, "oyster-https", 8192, nullptr, 1, nullptr) != pdPASS)
      Serial.println("Cloud worker could not start (RAM).");
  }
  updateOLED();


  Serial.println();
  Serial.println("==============================");
  Serial.println("EC SYSTEM CONTROLLER");
  Serial.println("SYSTEM READY");
  Serial.println("==============================");
}


// ============================================================
// MAIN LOOP
// ============================================================

// The controller is the authority for leaving manual operation. Read the
// seven output latches after all sequences and local commands have run.
void reportControllerChanges() {
  static const uint8_t pins[] = {EC_PUMP_PIN, EC_SMPS_PIN, DOSING_PIN,
    EO_SMPS_PIN, CLEAN_PUMP_PIN, WATER_VALVE_PIN, DRAIN_VALVES_PIN};
  uint16_t outputs = 0;
  for (size_t i = 0; i < sizeof(pins); ++i) {
    if (digitalRead(pins[i]) == RELAY_ON) outputs |= (1u << i);
  }
  if (serviceMode && systemState == STOPPED && outputs == 0) {
    serviceMode = false;
    remoteManualActive = false;
  }
  const uint32_t status = outputs | (uint32_t(systemState) << 10)
    | (uint32_t(serviceMode) << 7) | (uint32_t(polyLow) << 8)
    | (uint32_t(overflowActive) << 9);
  static uint32_t previous = UINT32_MAX;
  if (status != previous) {
    previous = status;
    reportDue = true;
    lastAppStatus = millis() - 2000;
  }
  publishAppStatus();
  queueReport();
}

void loop()
{

  readLevelSensors();
  updateBuzzer();

  checkButtons();
  if (remoteManualActive && (digitalRead(STOP_BUTTON) == LOW || overflowActive || polyLow || WiFi.status() != WL_CONNECTED || millis() - remoteManualAt >= REMOTE_SERVICE_LIMIT_MS)) {
    allOutputsOff();
    remoteManualActive = false;
    serviceMode = false;
    systemState = STOPPED;
    noteLocalStop();
    reportDue = true;
  }
  serviceConnectivity();

  updateStartSequence();

  updateStopSequence();

  updateCleaningSequence();

  checkServiceUART();
  reportControllerChanges();

  updateOLED();

  delay(10);
}


// ============================================================
// BUTTON HANDLING
// ============================================================

void checkButtons()
{
  bool startState =
    digitalRead(START_BUTTON);

  bool stopState =
    digitalRead(STOP_BUTTON);

  bool cleanState =
    digitalRead(CLEAN_BUTTON);


  // ==========================================================
  // START
  // ==========================================================

  if (
    previousStart == HIGH &&
    startState == LOW
  )
  {
    if (
      systemState == STOPPED &&
      !serviceMode
    )
    {
      startSystem();
    }
  }


  // ==========================================================
  // STOP
  // ==========================================================

  if (
    previousStop == HIGH &&
    stopState == LOW
  )
  {
    noteLocalStop();
    if (systemState != STOPPED) stopSystem();
    else { allOutputsOff(); remoteManualActive = false; }
    reportDue = true;
  }


  // ==========================================================
  // CLEAN
  // ==========================================================

  if (
    previousClean == HIGH &&
    cleanState == LOW
  )
  {
    Serial.println(
      "CLEAN BUTTON PRESSED"
    );


    // --------------------------------------------------------
    // SERVICE MODE INTERLOCK
    // --------------------------------------------------------

    if (serviceMode)
    {
      Serial.println(
        "CLEAN BLOCKED - SERVICE MODE"
      );

      return;
    }


    // --------------------------------------------------------
    // CLEAN ONLY WHEN SYSTEM IS STOPPED
    // --------------------------------------------------------

    if (
      systemState != STOPPED
    )
    {
      Serial.println(
        "CLEAN BLOCKED - SYSTEM RUNNING"
      );

      return;
    }


    // --------------------------------------------------------
    // START CLEANING
    // --------------------------------------------------------

    startCleaning();
  }


  previousStart = startState;
  previousStop = stopState;
  previousClean = cleanState;
}


// ============================================================
// LEVEL SENSOR READING
// ============================================================

void readLevelSensors()
{
  polyLow =
    (digitalRead(POLY_LOW_FLOAT_PIN) == LOW);

  overflowActive =
    (digitalRead(OVERFLOW_FLOAT_PIN) == LOW);
}


// ============================================================
// BUZZER
// ============================================================

void updateBuzzer()
{
  bool alarm =
    overflowActive || polyLow;

  if (!alarm)
  {
    digitalWrite(
      BUZZER_PIN,
      LOW
    );

    buzzerState = false;
    lastBuzzerTime = millis();

    return;
  }

  unsigned long interval =
    overflowActive
      ? OVERFLOW_BEEP_INTERVAL
      : POLY_BEEP_INTERVAL;

  unsigned long elapsed =
    millis() - lastBuzzerTime;

  if (!buzzerState)
  {
    if (elapsed >= interval)
    {
      digitalWrite(
        BUZZER_PIN,
        HIGH
      );

      buzzerState = true;
      lastBuzzerTime = millis();
    }
  }
  else
  {
    if (elapsed >= BUZZER_ON_TIME)
    {
      digitalWrite(
        BUZZER_PIN,
        LOW
      );

      buzzerState = false;
      lastBuzzerTime = millis();
    }
  }
}


// ============================================================
// ALERT MESSAGE
// ============================================================

void drawAlertMessage(int y)
{
  // Blink every 500 ms.

  if (
    (millis() / 500) % 2 == 0
  )
  {
    return;
  }

  display.setFont(
    ArialMT_Plain_10
  );

  String message;

  if (overflowActive)
  {
    message =
      "! TANK OVERFLOW !";
  }
  else
  {
    message =
      "! POLYMER LOW !";
  }

  int width =
    display.getStringWidth(message);

  display.drawString(
    (128 - width) / 2,
    y,
    message
  );
}


// ============================================================
// ============================================================
// START SYSTEM
// ============================================================

void startSystem()
{
  Serial.println();
  Serial.println("START PRESSED");


  // ----------------------------------------------------------
  // SAFETY
  // ----------------------------------------------------------

  allOutputsOff();


  // ----------------------------------------------------------
  // RESET ANIMATION
  // ----------------------------------------------------------

  barPosition = 0;
  barDirection = true;
  lastBarUpdate = millis();


  // ----------------------------------------------------------
  // START TIMER
  // ----------------------------------------------------------

  systemStartTime =
    millis();


  // ----------------------------------------------------------
  // EC PUMP
  // ----------------------------------------------------------

  digitalWrite(
    EC_PUMP_PIN,
    RELAY_ON
  );


  Serial.println(
    "EC PUMP -> ON"
  );


  systemState =
    STARTING_PUMP;

  stepStartTime =
    millis();
}


// ============================================================
// START SEQUENCE
// ============================================================

void updateStartSequence()
{
  unsigned long elapsed =
    millis() - stepStartTime;


  // ==========================================================
  // EC PUMP → EC SMPS
  // ==========================================================

  if (
    systemState == STARTING_PUMP &&
    elapsed >= EC_PUMP_TO_SMPS_DELAY
  )
  {
    digitalWrite(
      EC_SMPS_PIN,
      RELAY_ON
    );


    Serial.println(
      "EC SMPS -> ON"
    );


    systemState =
      STARTING_SMPS;

    stepStartTime =
      millis();
  }


  // ==========================================================
  // EC SMPS → DOSING
  // ==========================================================

  else if (
    systemState == STARTING_SMPS &&
    elapsed >= SMPS_TO_DOSING_DELAY
  )
  {
    digitalWrite(
      DOSING_PIN,
      RELAY_ON
    );


    Serial.println(
      "POLYMER DOSING -> ON"
    );


    systemState =
      STARTING_DOSING;

    stepStartTime =
      millis();
  }


  // ==========================================================
  // DOSING → EO SMPS
  // ==========================================================

  else if (
    systemState == STARTING_DOSING &&
    elapsed >= DOSING_TO_EO_DELAY
  )
  {
    digitalWrite(
      EO_SMPS_PIN,
      RELAY_ON
    );


    Serial.println(
      "EO SMPS -> ON"
    );


    systemState =
      RUNNING;


    Serial.println();
    Serial.println(
      "SYSTEM RUNNING"
    );
  }
}


// ============================================================
// STOP SYSTEM
// ============================================================

void stopSystem()
{
  Serial.println();
  Serial.println("STOP PRESSED");

  // One output OFF at a time.

  digitalWrite(
    DOSING_PIN,
    RELAY_OFF
  );

  Serial.println(
    "POLYMER DOSING -> OFF"
  );

  systemState =
    STOPPING_DOSING;

  stepStartTime =
    millis();
}


// ============================================================
// STOP SEQUENCE
// ============================================================

void updateStopSequence()
{
  unsigned long elapsed =
    millis() - stepStartTime;

  // DOSING OFF -> EO SMPS OFF

  if (
    systemState == STOPPING_DOSING &&
    elapsed >= STOP_DOSING_TO_EO_DELAY
  )
  {
    digitalWrite(
      EO_SMPS_PIN,
      RELAY_OFF
    );

    Serial.println(
      "EO SMPS -> OFF"
    );

    systemState =
      STOPPING_EO;

    stepStartTime =
      millis();
  }

  // EO SMPS OFF -> EC SMPS OFF

  else if (
    systemState == STOPPING_EO &&
    elapsed >= STOP_EO_TO_EC_SMPS_DELAY
  )
  {
    digitalWrite(
      EC_SMPS_PIN,
      RELAY_OFF
    );

    Serial.println(
      "EC SMPS -> OFF"
    );

    systemState =
      STOPPING_SMPS;

    stepStartTime =
      millis();
  }

  // EC SMPS OFF -> EC PUMP OFF

  else if (
    systemState == STOPPING_SMPS &&
    elapsed >= STOP_EC_SMPS_TO_PUMP_DELAY
  )
  {
    digitalWrite(
      EC_PUMP_PIN,
      RELAY_OFF
    );

    Serial.println(
      "EC PUMP -> OFF"
    );

    resetCleaningOutputs();

    systemState =
      STOPPED;

    Serial.println(
      "SYSTEM STOPPED"
    );
  }
}


// ============================================================
// START CLEANING
// ============================================================

void startCleaning()
{
  Serial.println();
  Serial.println("==============================");
  Serial.println("CLEANING STARTED");
  Serial.println("==============================");

  allOutputsOff();

  // Step 1: water valve ON
  digitalWrite(
    WATER_VALVE_PIN,
    RELAY_ON
  );

  Serial.println(
    "CLEANING: WATER VALVE -> ON"
  );

  systemState =
    CLEAN_WATER_RUNNING;

  stepStartTime =
    millis();
}


// ============================================================
// CLEANING SEQUENCE
// ============================================================

void updateCleaningSequence()
{
  unsigned long elapsed =
    millis() - stepStartTime;

  // Step 1: water valve ON -> wait -> cleaning pump ON

  if (
    systemState == CLEAN_WATER_RUNNING &&
    elapsed >= CLEAN_WATER_VALVE_TO_PUMP_DELAY
  )
  {
    digitalWrite(
      CLEAN_PUMP_PIN,
      RELAY_ON
    );

    Serial.println(
      "CLEANING: CLEANING PUMP -> ON"
    );

    systemState =
      CLEAN_PUMP_RUNNING;

    stepStartTime =
      millis();
  }

  // Step 2: pump runs for configured time -> OFF

  else if (
    systemState == CLEAN_PUMP_RUNNING &&
    elapsed >= CLEAN_PUMP_RUN_TIME
  )
  {
    digitalWrite(
      CLEAN_PUMP_PIN,
      RELAY_OFF
    );

    Serial.println(
      "CLEANING: CLEANING PUMP -> OFF"
    );

    systemState =
      CLEAN_DRAINING;

    stepStartTime =
      millis();
  }

  // Step 3: wait -> drain valves ON

  else if (
    systemState == CLEAN_DRAINING &&
    elapsed >= CLEAN_PUMP_TO_DRAIN_DELAY
  )
  {
    digitalWrite(
      DRAIN_VALVES_PIN,
      RELAY_ON
    );

    Serial.println(
      "CLEANING: DRAIN VALVES -> ON"
    );

    systemState =
      CLEAN_DRAIN_OFF_WAIT;

    stepStartTime =
      millis();
  }

  // Step 4: drain -> OFF

  else if (
    systemState == CLEAN_DRAIN_OFF_WAIT &&
    elapsed >= CLEAN_DRAIN_TIME
  )
  {
    digitalWrite(
      DRAIN_VALVES_PIN,
      RELAY_OFF
    );

    Serial.println(
      "CLEANING: DRAIN VALVES -> OFF"
    );

    systemState =
      CLEAN_COMPLETE;

    stepStartTime =
      millis();
  }

  // Step 5: wait -> water valve OFF

  else if (
    systemState == CLEAN_COMPLETE &&
    elapsed >= CLEAN_DRAIN_TO_WATER_OFF_DELAY
  )
  {
    digitalWrite(
      WATER_VALVE_PIN,
      RELAY_OFF
    );

    Serial.println(
      "CLEANING: WATER VALVE -> OFF"
    );

    Serial.println(
      "CLEANING COMPLETE"
    );

    systemState =
      CLEAN_START;

    stepStartTime =
      millis();
  }

  // Step 6: keep complete screen briefly

  else if (
    systemState == CLEAN_START &&
    elapsed >= 1500
  )
  {
    systemState =
      STOPPED;

    Serial.println(
      "SYSTEM READY"
    );
  }
}


// ============================================================
// UART FROM ARDUINO
// ============================================================

void checkServiceUART()
{
  if (
    Serial2.available()
  )
  {
    String command =
      Serial2.readStringUntil('\n');


    command.trim();


    if (
      command.length() == 0
    )
    {
      return;
    }


    Serial.print(
      "SERVICE COMMAND: "
    );

    Serial.println(
      command
    );


    processServiceCommand(
      command
    );
  }
}


// ============================================================
// SERVICE COMMAND PROCESSING
// ============================================================

void processServiceCommand(
  String command
)
{
  // ==========================================================
  // ALL OFF
  // ==========================================================

  if (
    command == "ALL_OFF"
  )
  {
    allOutputsOff();

    serviceMode =
      false;

    systemState =
      STOPPED;


    Serial.println(
      "ALL OUTPUTS -> OFF"
    );

    Serial.println(
      "SERVICE MODE -> OFF"
    );


    return;
  }


  // ==========================================================
  // PROCESS OUTPUTS
  // ==========================================================

  if (
    command == "EC_PUMP_ON"
  )
  {
    serviceMode = true;

    digitalWrite(
      EC_PUMP_PIN,
      RELAY_ON
    );

    return;
  }


  if (
    command == "EC_PUMP_OFF"
  )
  {
    serviceMode = true;

    digitalWrite(
      EC_PUMP_PIN,
      RELAY_OFF
    );

    return;
  }


  // ----------------------------------------------------------
  // EC SMPS
  // ----------------------------------------------------------

  if (
    command == "EC_SMPS_ON"
  )
  {
    serviceMode = true;

    digitalWrite(
      EC_SMPS_PIN,
      RELAY_ON
    );

    return;
  }


  if (
    command == "EC_SMPS_OFF"
  )
  {
    serviceMode = true;

    digitalWrite(
      EC_SMPS_PIN,
      RELAY_OFF
    );

    return;
  }


  // ----------------------------------------------------------
  // DOSING
  // ----------------------------------------------------------

  if (
    command == "DOSING_ON"
  )
  {
    serviceMode = true;

    digitalWrite(
      DOSING_PIN,
      RELAY_ON
    );

    return;
  }


  if (
    command == "DOSING_OFF"
  )
  {
    serviceMode = true;

    digitalWrite(
      DOSING_PIN,
      RELAY_OFF
    );

    return;
  }


  // ----------------------------------------------------------
  // EO SMPS
  // ----------------------------------------------------------

  if (
    command == "EO_SMPS_ON"
  )
  {
    serviceMode = true;

    digitalWrite(
      EO_SMPS_PIN,
      RELAY_ON
    );

    return;
  }


  if (
    command == "EO_SMPS_OFF"
  )
  {
    serviceMode = true;

    digitalWrite(
      EO_SMPS_PIN,
      RELAY_OFF
    );

    return;
  }


  // ==========================================================
  // CLEANING PUMP
  // ==========================================================

  if (
    command == "CLEAN_PUMP_ON"
  )
  {
    serviceMode = true;

    digitalWrite(
      CLEAN_PUMP_PIN,
      RELAY_ON
    );

    return;
  }


  if (
    command == "CLEAN_PUMP_OFF"
  )
  {
    serviceMode = true;

    digitalWrite(
      CLEAN_PUMP_PIN,
      RELAY_OFF
    );

    return;
  }


  // ==========================================================
  // WATER VALVE
  // ==========================================================

  if (
    command == "WATER_VALVE_ON"
  )
  {
    serviceMode = true;

    digitalWrite(
      WATER_VALVE_PIN,
      RELAY_ON
    );

    return;
  }


  if (
    command == "WATER_VALVE_OFF"
  )
  {
    serviceMode = true;

    digitalWrite(
      WATER_VALVE_PIN,
      RELAY_OFF
    );

    return;
  }


  // ==========================================================
  // DRAIN VALVES / R7
  // ==========================================================

  if (
    command == "DRAIN_VALVES_ON"
  )
  {
    serviceMode = true;

    digitalWrite(
      DRAIN_VALVES_PIN,
      RELAY_ON
    );

    return;
  }


  if (
    command == "DRAIN_VALVES_OFF"
  )
  {
    serviceMode = true;

    digitalWrite(
      DRAIN_VALVES_PIN,
      RELAY_OFF
    );

    return;
  }
}


// ============================================================
// ALL OUTPUTS OFF
// ============================================================

void allOutputsOff()
{
  // ----------------------------------------------------------
  // PROCESS
  // ----------------------------------------------------------

  digitalWrite(
    EC_PUMP_PIN,
    RELAY_OFF
  );

  digitalWrite(
    EC_SMPS_PIN,
    RELAY_OFF
  );

  digitalWrite(
    DOSING_PIN,
    RELAY_OFF
  );

  digitalWrite(
    EO_SMPS_PIN,
    RELAY_OFF
  );


  // ----------------------------------------------------------
  // CLEANING
  // ----------------------------------------------------------

  digitalWrite(
    CLEAN_PUMP_PIN,
    RELAY_OFF
  );

  digitalWrite(
    WATER_VALVE_PIN,
    RELAY_OFF
  );

  digitalWrite(
    DRAIN_VALVES_PIN,
    RELAY_OFF
  );
}


// ============================================================
// RESET CLEANING OUTPUTS
// ============================================================

void resetCleaningOutputs()
{
  digitalWrite(
    CLEAN_PUMP_PIN,
    RELAY_OFF
  );

  digitalWrite(
    WATER_VALVE_PIN,
    RELAY_OFF
  );

  digitalWrite(
    DRAIN_VALVES_PIN,
    RELAY_OFF
  );
}


// ============================================================
// OLED UPDATE
// ============================================================

void updateOLED()
{
  // ----------------------------------------------------------
  // SERVICE MODE
  // ----------------------------------------------------------

  if (
    serviceMode
  )
  {
    updateServiceDisplay();

    return;
  }


  // ----------------------------------------------------------
  // NORMAL USER DISPLAY
  // ----------------------------------------------------------

  if (
    systemState == STOPPED
  )
  {
    updateStoppedDisplay();
  }


  else if (
    systemState == STARTING_PUMP ||
    systemState == STARTING_SMPS ||
    systemState == STARTING_DOSING
  )
  {
    updateStartingDisplay();
  }


  else if (
    systemState == RUNNING
  )
  {
    updateRunningDisplay();
  }


  else if (
    systemState == STOPPING_DOSING ||
    systemState == STOPPING_EO ||
    systemState == STOPPING_SMPS
  )
  {
    updateStoppingDisplay();
  }


  else if (
    systemState == CLEAN_WATER_RUNNING ||
    systemState == CLEAN_PUMP_RUNNING ||
    systemState == CLEAN_DRAINING ||
    systemState == CLEAN_DRAIN_OFF_WAIT
  )
  {
    updateCleaningDisplay();
  }


  else if (
    systemState == CLEAN_COMPLETE ||
    systemState == CLEAN_START
  )
  {
    updateCleaningCompleteDisplay();
  }
}


// ============================================================
// STOPPED DISPLAY
// ============================================================

void updateStoppedDisplay()
{
  display.clear();

  display.setFont(
    ArialMT_Plain_10
  );

  String title =
    "EC SYSTEM";

  int titleWidth =
    display.getStringWidth(title);

  display.drawString(
    (128 - titleWidth) / 2,
    4,
    title
  );

  display.setFont(
    ArialMT_Plain_16
  );

  String ready =
    "SYSTEM READY";

  int readyWidth =
    display.getStringWidth(ready);

  display.drawString(
    (128 - readyWidth) / 2,
    22,
    ready
  );

  display.setFont(
    ArialMT_Plain_10
  );

  String status =
    "● READY";

  int statusWidth =
    display.getStringWidth(status);

  display.drawString(
    (128 - statusWidth) / 2,
    42,
    status
  );

  if (overflowActive || polyLow)
  {
    drawAlertMessage(54);
  }
  else
  {
    display.drawString(
      15,
      55,
      "START"
    );

    display.drawString(
      82,
      55,
      "CLEAN"
    );
  }

  display.display();
}


// ============================================================
// STARTING DISPLAY
// ============================================================

void updateStartingDisplay()
{
  display.clear();

  display.setFont(
    ArialMT_Plain_10
  );


  display.drawString(
    0,
    0,
    "EC SYSTEM"
  );


  display.setFont(
    ArialMT_Plain_16
  );


  display.drawString(
    8,
    16,
    "SYSTEM STARTING"
  );


  display.setFont(
    ArialMT_Plain_10
  );


  // ----------------------------------------------------------
  // MOVING BAR
  // ----------------------------------------------------------

  if (
    millis() - lastBarUpdate >= 120
  )
  {
    lastBarUpdate =
      millis();


    if (
      barDirection
    )
    {
      barPosition++;


      if (
        barPosition >= 11
      )
      {
        barDirection =
          false;
      }
    }
    else
    {
      barPosition--;


      if (
        barPosition <= 0
      )
      {
        barDirection =
          true;
      }
    }
  }


  int barX = 20;
  int barY = 40;
  int barWidth = 88;
  int barHeight = 8;


  display.drawRect(
    barX,
    barY,
    barWidth,
    barHeight
  );


  int blockWidth = 14;


  int blockX =
    barX +
    2 +
    (barPosition * 6);


  display.fillRect(
    blockX,
    barY + 2,
    blockWidth,
    barHeight - 4
  );


  if (overflowActive || polyLow)
  {
    drawAlertMessage(52);
  }
  else
  {
    display.drawString(
      36,
      52,
      "PLEASE WAIT"
    );
  }


  display.display();
}


// ============================================================
// RUNNING DISPLAY
// ============================================================

void updateRunningDisplay()
{
  display.clear();


  display.setFont(
    ArialMT_Plain_10
  );


  display.drawString(
    0,
    0,
    "EC SYSTEM"
  );


  display.setFont(
    ArialMT_Plain_16
  );


  display.drawString(
    13,
    16,
    "SYSTEM RUNNING"
  );


  display.setFont(
    ArialMT_Plain_10
  );


  // ----------------------------------------------------------
  // PULSING ACTIVE
  // ----------------------------------------------------------

  if (
    millis() - lastPulse >= 500
  )
  {
    lastPulse =
      millis();

    pulseState =
      !pulseState;
  }


  if (
    pulseState
  )
  {
    display.drawString(
      43,
      39,
      "● ACTIVE"
    );
  }
  else
  {
    display.drawString(
      43,
      39,
      "○ ACTIVE"
    );
  }


  // ----------------------------------------------------------
  // RUNTIME
  // ----------------------------------------------------------

  unsigned long runtime =
    millis() - systemStartTime;


  unsigned long totalSeconds =
    runtime / 1000;


  unsigned int hours =
    totalSeconds / 3600;


  unsigned int minutes =
    (totalSeconds % 3600) / 60;


  unsigned int seconds =
    totalSeconds % 60;


  char timeText[20];


  sprintf(
    timeText,
    "%02u:%02u:%02u",
    hours,
    minutes,
    seconds
  );


  if (overflowActive || polyLow)
  {
    drawAlertMessage(53);
  }
  else
  {
    display.drawString(
      38,
      53,
      timeText
    );
  }


  display.display();
}


// ============================================================
// STOPPING DISPLAY
// ============================================================

void updateStoppingDisplay()
{
  display.clear();


  display.setFont(
    ArialMT_Plain_10
  );


  display.drawString(
    0,
    0,
    "EC SYSTEM"
  );


  display.setFont(
    ArialMT_Plain_16
  );


  display.drawString(
    13,
    18,
    "SYSTEM STOPPING"
  );


  display.setFont(
    ArialMT_Plain_10
  );


  display.drawString(
    43,
    42,
    "● ● ●"
  );


  if (overflowActive || polyLow)
  {
    drawAlertMessage(54);
  }
  else
  {
    display.drawString(
      32,
      54,
      "PLEASE WAIT"
    );
  }


  display.display();
}


// ============================================================
// CLEANING DISPLAY
// ============================================================

void updateCleaningDisplay()
{
  display.clear();

  display.setFont(
    ArialMT_Plain_10
  );

  display.drawString(
    0,
    0,
    "EC SYSTEM"
  );

  display.setFont(
    ArialMT_Plain_16
  );

  String title;

  if (
    systemState == CLEAN_WATER_RUNNING
  )
  {
    title = "FILLING";
  }
  else if (
    systemState == CLEAN_PUMP_RUNNING
  )
  {
    title = "CLEANING";
  }
  else
  {
    title = "DRAINING";
  }

  int titleWidth =
    display.getStringWidth(title);

  display.drawString(
    (128 - titleWidth) / 2,
    18,
    title
  );

  display.setFont(
    ArialMT_Plain_10
  );

  if (
    systemState == CLEAN_WATER_RUNNING
  )
  {
    display.drawString(
      37,
      40,
      "● FILLING"
    );
  }
  else if (
    systemState == CLEAN_PUMP_RUNNING
  )
  {
    display.drawString(
      31,
      40,
      "● CLEANING"
    );
  }
  else
  {
    display.drawString(
      34,
      40,
      "● DRAINING"
    );
  }

  if (overflowActive || polyLow)
  {
    drawAlertMessage(53);
  }
  else
  {
    display.drawString(
      28,
      53,
      "PLEASE WAIT"
    );
  }

  display.display();
}


// ============================================================
// CLEANING COMPLETE
// ============================================================

void updateCleaningCompleteDisplay()
{
  display.clear();


  display.setFont(
    ArialMT_Plain_10
  );


  display.drawString(
    0,
    0,
    "EC SYSTEM"
  );


  display.setFont(
    ArialMT_Plain_16
  );


  display.drawString(
    16,
    18,
    "CLEAN COMPLETE"
  );


  display.setFont(
    ArialMT_Plain_10
  );


  display.drawString(
    37,
    42,
    "● READY"
  );


  display.display();
}


// ============================================================
// SERVICE MODE DISPLAY
// ============================================================

void updateServiceDisplay()
{
  display.clear();


  display.setFont(
    ArialMT_Plain_10
  );


  display.drawString(
    0,
    0,
    "EC SYSTEM"
  );


  display.setFont(
    ArialMT_Plain_16
  );


  display.drawString(
    10,
    18,
    "SERVICE MODE"
  );


  display.setFont(
    ArialMT_Plain_10
  );


  display.drawString(
    22,
    42,
    "● CONTROLS ACTIVE"
  );


  display.drawString(
    24,
    54,
    "TECHNICIAN MODE"
  );


  display.display();
}

// ============================================================
// OYSTER BLE / WI-FI IMPLEMENTATION
// ============================================================

String makeOysterHardwareId() {
  // Stable 48-bit MAC-derived identifier; format matches app registration rules.
  uint64_t mac = ESP.getEfuseMac();
  char id[32];
  snprintf(id, sizeof(id), "OYSTER-ESP32-%012llX", (unsigned long long)(mac & 0xFFFFFFFFFFFFULL));
  return String(id);
}

void loadCloudCredentials() {
  oysterPrefs.begin("oyster-cloud", true);
  CloudIdentity stored{};
  if (oysterPrefs.getBytesLength("identity") == sizeof(stored) &&
      oysterPrefs.getBytes("identity", &stored, sizeof(stored)) == sizeof(stored)) {
    stored.id[sizeof(stored.id)-1] = 0;
    stored.token[sizeof(stored.token)-1] = 0;
    OYSTER_DEVICE_ID = stored.id;
    OYSTER_DEVICE_TOKEN = stored.token;
  } else {
    OYSTER_DEVICE_ID = oysterPrefs.getString("device_id", "");
    OYSTER_DEVICE_TOKEN = oysterPrefs.getString("device_token", "");
  }
  oysterPrefs.end();
  if (OYSTER_DEVICE_ID.length() && OYSTER_DEVICE_TOKEN.length()) {
    Serial.println("Stored cloud credentials loaded.");
  } else {
    Serial.println("Cloud not registered yet; register from the authenticated OYSTER app.");
  }
}

void startOysterBLE() {
  NimBLEDevice::init(BLE_DEVICE_NAME);
  NimBLEServer* server = NimBLEDevice::createServer();
  oysterServer = server;
  server->advertiseOnDisconnect(true);
  NimBLEDevice::setMTU(517);
  NimBLEService* service = server->createService(BLE_SERVICE_UUID);

  NimBLECharacteristic* info = service->createCharacteristic(BLE_INFO_UUID, NIMBLE_PROPERTY::READ);
  DynamicJsonDocument infoDoc(256);
  infoDoc["id"] = oysterHardwareId;
  infoDoc["device_id"] = oysterHardwareId;
  infoDoc["hardware_id"] = oysterHardwareId;
  infoDoc["fw"] = FIRMWARE_VERSION;
  infoDoc["firmware"] = FIRMWARE_VERSION;
  infoDoc["name"] = BLE_DEVICE_NAME;
  infoDoc["device_name"] = BLE_DEVICE_NAME;
  String infoJson;
  serializeJson(infoDoc, infoJson);
  info->setValue(infoJson.c_str());

  NimBLECharacteristic* wifi = service->createCharacteristic(BLE_WIFI_UUID, NIMBLE_PROPERTY::WRITE | NIMBLE_PROPERTY::WRITE_NR);
  wifi->setCallbacks(new OysterWiFiCallbacks());

  oysterStatusCharacteristic = service->createCharacteristic(
    BLE_STATUS_UUID, NIMBLE_PROPERTY::READ | NIMBLE_PROPERTY::NOTIFY);
  oysterStatusCharacteristic->setValue("{\"ble\":\"ready\",\"wifi\":\"disconnected\"}");

  oysterCommandCharacteristic = service->createCharacteristic(BLE_COMMAND_UUID, NIMBLE_PROPERTY::WRITE | NIMBLE_PROPERTY::WRITE_NR);
  oysterCommandCharacteristic->setCallbacks(new OysterCommandCallbacks());

  service->start();
  NimBLEAdvertising* advertising = NimBLEDevice::getAdvertising();
  advertising->addServiceUUID(BLE_SERVICE_UUID);
  advertising->enableScanResponse(true);
  advertising->setName(BLE_DEVICE_NAME);
  NimBLEDevice::startAdvertising();
  Serial.println("OYSTER BLE advertising started; scan for OYSTER-ESP32 in the app.");
}

// Keep a complete readable value. On small negotiated MTUs the app reassembles
// notifications until it has a complete JSON object.
void sendBleStatus(const String& payload) {
  if (!oysterStatusCharacteristic) return;
  oysterStatusCharacteristic->setValue(payload.c_str());
  for (uint16_t peer : oysterServer->getPeerDevices()) {
    const uint16_t mtu = oysterServer->getPeerMTU(peer);
    if (mtu < 23) continue;
    for (size_t offset = 0; offset < payload.length();) {
      size_t n = min(size_t(mtu - 3), size_t(payload.length() - offset));
      if (!oysterStatusCharacteristic->notify(
            reinterpret_cast<const uint8_t*>(payload.c_str() + offset), n, peer)) break;
      offset += n;
    }
  }
}

void setOysterWifiStatus(const char* wifiState, const char* reason) {
  DynamicJsonDocument doc(384);
  doc["wifi"] = wifiState;  // App expects a string status such as "connected".
  doc["wifi_connected"] = !strcmp(wifiState, "connected") && WiFi.status() == WL_CONNECTED;
  doc["ip"] = WiFi.status() == WL_CONNECTED ? WiFi.localIP().toString() : "";
  if (WiFi.status() == WL_CONNECTED) doc["ssid"] = WiFi.SSID();
  if (reason && reason[0]) doc["reason"] = reason;
  if (reason && strcmp(reason, "cloud_credentials_saved") == 0) {
    doc["cloud"] = "configured";
    doc["cloud_configured"] = true;
  }

  String payload;
  serializeJson(doc, payload);
  sendBleStatus(payload);
  Serial.println("BLE status: " + payload);
}


void connectSavedWiFi() {
  if (oysterPrefs.begin("oyster-wifi", true)) {
    SavedNetwork stored{};
    if (oysterPrefs.getBytesLength("network") == sizeof(stored) &&
        oysterPrefs.getBytes("network", &stored, sizeof(stored)) == sizeof(stored)) {
      stored.ssid[sizeof(stored.ssid) - 1] = 0;
      stored.password[sizeof(stored.password) - 1] = 0;
      savedSSID = stored.ssid;
      savedPassword = stored.password;
    } else {
      savedSSID = oysterPrefs.getString("ssid", "");
      savedPassword = oysterPrefs.getString("password", "");
    }
    oysterPrefs.end();
  }
  WiFi.persistent(false);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);

  if (savedSSID.length()) {
    Serial.printf("Connecting to saved Wi-Fi: %s\n", savedSSID.c_str());
    WiFi.begin(savedSSID.c_str(), savedPassword.c_str());
    wifiConnecting = true;
    wifiConnectStarted = millis();
    lastWifiAttempt = millis();
    setOysterWifiStatus("connecting", "");
  } else {
    Serial.println("No saved Wi-Fi. Use the app over BLE to provision credentials.");
    setOysterWifiStatus("disconnected", "");
  }
}

void maintainWiFi() {
  // Start a new provisioning attempt requested by the BLE callback.
  if (wifiProvisionRequested) {
    wifiProvisionRequested = false;
    WiFi.mode(WIFI_STA);
    WiFi.disconnect(false, false);
    delay(50);
    WiFi.begin(pendingSSID.c_str(), pendingPassword.c_str());
    wifiConnecting = true;
    wifiConnectStarted = millis();
    lastWifiAttempt = millis();
    setOysterWifiStatus("connecting", "");
  }

  if (wifiConnecting) {
    if (WiFi.status() == WL_CONNECTED && (!pendingSSID.length() || WiFi.SSID() == pendingSSID)) {
      Serial.printf("Wi-Fi connected. IP: %s\n", WiFi.localIP().toString().c_str());

      // Only save credentials after a successful connection.
      if (pendingSSID.length()) {
        SavedNetwork stored{};
        pendingSSID.toCharArray(stored.ssid, sizeof(stored.ssid));
        pendingPassword.toCharArray(stored.password, sizeof(stored.password));
        size_t saved = 0;
        if (oysterPrefs.begin("oyster-wifi", false)) {
          saved = oysterPrefs.putBytes("network", &stored, sizeof(stored));
          oysterPrefs.end();
        }
        if (saved != sizeof(stored)) {
          wifiConnecting = false;
          pendingSSID = pendingPassword = "";
          WiFi.disconnect(false, false);
          lastWifiAttempt = millis();
          setOysterWifiStatus("failed", "wifi_storage_failed");
          return;
        }
        savedSSID = pendingSSID;
        savedPassword = pendingPassword;
        pendingSSID = "";
        pendingPassword = "";
        Serial.println("New Wi-Fi credentials saved for next boot.");
      }
      wifiConnecting = false;
      reportDue = true;
      setOysterWifiStatus("connected", "");
      return;
    }

    if (millis() - wifiConnectStarted >= 20000UL) {
      Serial.println("Wi-Fi connection timed out; check SSID/password and 2.4 GHz network.");
      wifiConnecting = false;
      pendingSSID = "";
      pendingPassword = "";
      WiFi.disconnect(false, false);
      setOysterWifiStatus("failed", "timeout");
      lastWifiAttempt = millis();
    }
    return;
  }

  if (WiFi.status() == WL_CONNECTED) return;
  if (!savedSSID.length()) return;
  if (millis() - lastWifiAttempt < 10000UL) return;

  lastWifiAttempt = millis();
  Serial.println("Wi-Fi disconnected; retrying saved network...");
  WiFi.disconnect(false, false);
  WiFi.begin(savedSSID.c_str(), savedPassword.c_str());
  wifiConnecting = true;
  wifiConnectStarted = millis();
  setOysterWifiStatus("connecting", "");
}

String currentSystemStateName() {
  switch (systemState) {
    case STOPPED: return "STOPPED";
    case STARTING_PUMP: return "STARTING_PUMP";
    case STARTING_SMPS: return "STARTING_SMPS";
    case STARTING_DOSING: return "STARTING_DOSING";
    case RUNNING: return "RUNNING";
    case STOPPING_DOSING: return "STOPPING_DOSING";
    case STOPPING_EO: return "STOPPING_EO";
    case STOPPING_SMPS: return "STOPPING_SMPS";
    case CLEAN_START: return "CLEAN_START";
    case CLEAN_WATER_RUNNING: return "CLEAN_WATER_RUNNING";
    case CLEAN_PUMP_RUNNING: return "CLEAN_PUMP_RUNNING";
    case CLEAN_DRAINING: return "CLEAN_DRAINING";
    case CLEAN_DRAIN_OFF_WAIT: return "CLEAN_DRAIN_OFF_WAIT";
    case CLEAN_COMPLETE: return "CLEAN_COMPLETE";
    default: return "UNKNOWN";
  }
}

void publishAppStatus() {
  if (!oysterStatusCharacteristic || millis() - lastAppStatus < 2000) return;
  lastAppStatus = millis();
  DynamicJsonDocument doc(512);
  doc["device_id"] = oysterHardwareId;
  doc["hardware_id"] = oysterHardwareId;
  doc["wifi"] = wifiConnecting ? "connecting" : WiFi.status() == WL_CONNECTED ? "connected" : "disconnected";
  doc["wifi_connected"] = !wifiConnecting && WiFi.status() == WL_CONNECTED;
  doc["ip"] = WiFi.status() == WL_CONNECTED ? WiFi.localIP().toString() : "";
  if (!wifiConnecting && WiFi.status() == WL_CONNECTED) doc["ssid"] = WiFi.SSID();
  doc["state"] = currentSystemStateName();
  doc["runtime_seconds"] = systemState == RUNNING ? (millis() - systemStartTime) / 1000 : 0;
  doc["polymer_low"] = polyLow;
  doc["settling_tank_high"] = overflowActive;
  doc["service_mode"] = serviceMode;
  String payload;
  serializeJson(doc, payload);
  sendBleStatus(payload);
}

void handleAppCommand(String command) {
  Serial.printf("APP COMMAND: %s\n", command.c_str());
  if (command == "START") {
    if (systemState == STOPPED && !serviceMode) startSystem();
  } else if (command == "STOP") {
    // STOP is always accepted, including when state reporting is stale or already stopped.
    // Preserve the normal sequenced stop when running; force all outputs OFF if already stopped.
    if (systemState != STOPPED) stopSystem();
    else allOutputsOff();
  } else if (command == "CLEAN") {
    if (systemState == STOPPED && !serviceMode) startCleaning();
  } else if (command == "ALL_OFF") {
    allOutputsOff();
    serviceMode = false;
    systemState = STOPPED;
  } else {
    // Preserve the existing technician command names and behavior.
    processServiceCommand(command);
  }
  publishAppStatus();
}


// ============================================================
// CLOUD REMOTE CONTROL
// API contract expected by this firmware:
//   POST /telemetry  -> device-authenticated JSON telemetry
//   GET  /commands?device_id=<uuid> -> {"commands":[{"id":"...","command":"START|STOP|CLEAN","payload":{}}]}
//   POST /ack        -> {"id":"...","status":"acknowledged|rejected","message":"..."}
// The server MUST authenticate the device, verify ownership/permissions,
// enforce expiry and STOP priority, and return only commands for this device.
// ============================================================

void publishIdentity() {
  ++identityGeneration;
  if (!identities) return;
  CloudIdentity identity{};
  identity.generation = identityGeneration;
  OYSTER_DEVICE_ID.toCharArray(identity.id, sizeof(identity.id));
  OYSTER_DEVICE_TOKEN.toCharArray(identity.token, sizeof(identity.token));
  xQueueOverwrite(identities, &identity);
  reportDue = true;
}

void queueReport() {
  if (!reports || !OYSTER_DEVICE_ID.length() || WiFi.status() != WL_CONNECTED) return;
  if (!reportDue && millis() - lastReportAt < TELEMETRY_MS) return;
  StaticJsonDocument<896> doc;
  doc["device_id"] = OYSTER_DEVICE_ID;
  doc["hardware_id"] = oysterHardwareId;
  doc["firmware"] = FIRMWARE_VERSION;
  doc["raw_state"] = currentSystemStateName();
  doc["remote_service"] = true;
  doc["ssid"] = WiFi.SSID();
  doc["ip"] = WiFi.localIP().toString();
  // The deployed API accepts only READY, RUNNING, CLEANING, FAULT and OFFLINE.
  // A starting/stopping unit must not appear READY for another START.
  if (systemState == STOPPED) doc["state"] = "READY";
  else if (systemState >= CLEAN_START && systemState <= CLEAN_COMPLETE) doc["state"] = "CLEANING";
  else doc["state"] = "RUNNING";
  doc["runtime_seconds"] = systemState == RUNNING ? (millis() - systemStartTime) / 1000 : 0;
  doc["wifi_connected"] = true;
  doc["service_mode"] = serviceMode;
  doc["polymer_low"] = polyLow;
  doc["settling_tank_high"] = overflowActive;
  doc["outputs"]["ec_pump"] = digitalRead(EC_PUMP_PIN) == RELAY_ON;
  doc["outputs"]["ec_smps"] = digitalRead(EC_SMPS_PIN) == RELAY_ON;
  doc["outputs"]["polymer_pump"] = digitalRead(DOSING_PIN) == RELAY_ON;
  doc["outputs"]["eo_smps"] = digitalRead(EO_SMPS_PIN) == RELAY_ON;
  doc["outputs"]["cleaning_pump"] = digitalRead(CLEAN_PUMP_PIN) == RELAY_ON;
  doc["outputs"]["ec_water_solenoid"] = digitalRead(WATER_VALVE_PIN) == RELAY_ON;
  doc["outputs"]["drain_solenoids"] = digitalRead(DRAIN_VALVES_PIN) == RELAY_ON;
  Report report{};
  if (doc.overflowed() || measureJson(doc) >= sizeof(report.json)) return;
  report.generation = identityGeneration;
  serializeJson(doc, report.json, sizeof(report.json));
  xQueueOverwrite(reports, &report);
  lastReportAt = millis();
  reportDue = false;
}

void noteLocalStop() {
  localStopAt = time(nullptr);
}

bool applyRemote(const RemoteCommand& cmd) {
  if (cmd.generation != identityGeneration || WiFi.status() != WL_CONNECTED ||
      time(nullptr) >= cmd.expires) return false;
  if (!strcmp(cmd.name, "ALL_OFF")) {
    allOutputsOff();
    serviceMode = false;
    remoteManualActive = false;
    systemState = STOPPED;
    noteLocalStop();
    return true;
  }
  if (!strcmp(cmd.name, "STOP")) {
    noteLocalStop();
    remoteManualActive = false;
    if (systemState == STOPPED) allOutputsOff();
    else if (systemState < STOPPING_DOSING || systemState > STOPPING_SMPS) stopSystem();
    return true;
  }
  if (digitalRead(STOP_BUTTON) == LOW || cmd.created <= localStopAt || systemState != STOPPED) return false;
  if (!strcmp(cmd.name, "SET_OUTPUT")) {
    if (!cmd.validOutput) return false;
    if (cmd.on && (overflowActive || polyLow)) return false;
    // Reject unknown keys; EO energization also requires explicit server configuration.
    const char* key = cmd.output;
    int pin = -1;
    if (!strcmp(key, "ec_pump")) pin = EC_PUMP_PIN;
    else if (!strcmp(key, "ec_smps")) pin = EC_SMPS_PIN;
    else if (!strcmp(key, "polymer_pump")) pin = DOSING_PIN;
    else if (!strcmp(key, "eo_smps")) { if (cmd.on && !cmd.eoEnabled) return false; pin = EO_SMPS_PIN; }
    else if (!strcmp(key, "cleaning_pump")) pin = CLEAN_PUMP_PIN;
    else if (!strcmp(key, "ec_water_solenoid")) pin = WATER_VALVE_PIN;
    else if (!strcmp(key, "drain_solenoids")) pin = DRAIN_VALVES_PIN;
    if (pin < 0) return false;
    // Do not energize EC power or dosing without EC circulation.
    if (cmd.on && (pin == EC_SMPS_PIN || pin == DOSING_PIN || pin == EO_SMPS_PIN) && digitalRead(EC_PUMP_PIN) != RELAY_ON) return false;
    if (!cmd.on && pin == EC_PUMP_PIN) {
      digitalWrite(EC_SMPS_PIN, RELAY_OFF);
      digitalWrite(EO_SMPS_PIN, RELAY_OFF);
      digitalWrite(DOSING_PIN, RELAY_OFF);
    }
    digitalWrite(pin, cmd.on ? RELAY_ON : RELAY_OFF);
    serviceMode = true;
    remoteManualActive = true;
    remoteManualAt = millis();
    return true;
  }
  if (serviceMode || overflowActive) return false;
  if (!strcmp(cmd.name, "START") && !polyLow) { startSystem(); return true; }
  if (!strcmp(cmd.name, "CLEAN")) { startCleaning(); return true; }
  return false;
}

void serviceConnectivity() {
  char local[32]{};
  if (urgentLocal && xQueueReceive(urgentLocal, &local, 0) == pdPASS) {
    noteLocalStop();
    handleAppCommand(String(local));
    remoteManualActive = false;
    reportDue = true;
  } else if (localCommands && xQueueReceive(localCommands, &local, 0) == pdPASS) {
    handleAppCommand(String(local));
    reportDue = true;
  }
  BleWrite write{};
  if (provisioningWrites && xQueueReceive(provisioningWrites, &write, 0) == pdPASS)
    applyProvisioning(String(write.value));
  RemoteCommand cmd{};
  if (remoteCommands && receipts && xQueueReceive(remoteCommands, &cmd, 0) == pdPASS) {
    Receipt receipt{};
    strlcpy(receipt.id, cmd.id, sizeof(receipt.id));
    receipt.accepted = applyRemote(cmd);
    xQueueOverwrite(receipts, &receipt);
    Serial.printf("Wi-Fi %s %s\n", cmd.name, receipt.accepted ? "accepted" : "rejected");
    reportDue = true;
  }
  maintainWiFi();
}

// Supabase returns UTC timestamptz values with optional fractional seconds.
time_t parseUtc(const char* value) {
  if (!value || strlen(value) < 20) return 0;
  struct tm t{};
  char* end = strptime(value, "%Y-%m-%dT%H:%M:%S", &t);
  if (!end) return 0;
  if (*end == '.') {
    ++end;
    while (*end >= '0' && *end <= '9') ++end;
  }
  if (strcmp(end, "Z") && strcmp(end, "+00:00")) return 0;
  return mktime(&t);  // configTime(0, 0, ...) sets TZ to UTC.
}

// Owned exclusively by cloudWorker. Keep one verified connection to the API.
static WiFiClientSecure cloudSocket;
static HTTPClient cloudHttp;
// All DNS, TLS, HTTP parsing and timeouts run outside the plant loop.
int cloudRequest(const CloudIdentity& identity, const char* path, const char* body, String* response) {
  WiFiClientSecure& client = cloudSocket;
  HTTPClient& http = cloudHttp;
  http.setReuse(true);
  http.setConnectTimeout(6000);
  http.setTimeout(5000);
  if (!http.begin(client, String(OYSTER_CLOUD_BASE_URL) + path)) return -1;
  http.addHeader("Authorization", String("Bearer ") + identity.token);
  http.addHeader("X-Oyster-Device-ID", identity.id);
  http.addHeader("Content-Type", "application/json");
  int code = body ? http.POST(String(body)) : http.GET();
  if (code >= 200 && code < 300) {
    // Every successful OYSTER API response is JSON. Consume its full body
    // before another request can use the same socket.
    String data = http.getString();
    if (!data.length() || (http.getSize() >= 0 && int(data.length()) != http.getSize())) {
      code = HTTPC_ERROR_CONNECTION_LOST;
    } else if (response) {
      *response = data;
    }
  }
  if (code < 200 || code >= 300) {
    http.setReuse(false);
    char tlsError[105]{};
    if (code < 0) client.lastError(tlsError, sizeof(tlsError));
    const char* operation = body ? path + 1 : "commands";
    Serial.printf("Wi-Fi API %s: HTTP %d %s; free=%u largest=%u\n",
                  operation,
                  code, tlsError, ESP.getFreeHeap(), ESP.getMaxAllocHeap());
  }
  http.end();
  return code;
}

bool fetchCommand(const CloudIdentity& identity, RemoteCommand& cmd, bool& found) {
  found = false;
  String response;
  const String path = String("/commands?device_id=") + identity.id;
  if (cloudRequest(identity, path.c_str(), nullptr, &response) != 200) return false;
  DynamicJsonDocument doc(6144);  // Server returns at most ten entries.
  if (deserializeJson(doc, response) || !doc["commands"].is<JsonArray>()) return false;
  // v6 returns pending unexpired commands, with STOP first.
  for (JsonObject item : doc["commands"].as<JsonArray>()) {
    const char* id = item["id"] | "";
    const char* name = item["command"] | "";
    if (strlen(id) != 36 || strlen(name) >= sizeof(cmd.name)) continue;
    cmd.generation = identity.generation;
    strlcpy(cmd.id, id, sizeof(cmd.id));
    strlcpy(cmd.name, name, sizeof(cmd.name));
    cmd.eoEnabled = doc["eo_enabled"] == true;
    JsonObject payload = item["payload"].as<JsonObject>();
    const char* output = payload["output"] | "";
    cmd.validOutput = payload["on"].is<bool>() && strlen(output) > 0 && strlen(output) < sizeof(cmd.output);
    if (cmd.validOutput) { strlcpy(cmd.output, output, sizeof(cmd.output)); cmd.on = payload["on"].as<bool>(); }
    cmd.expires = parseUtc(item["expires_at"] | "");
    cmd.created = parseUtc(item["created_at"] | "");
    found = true;
    break;
  }
  return true;
}

bool sendReceipt(const CloudIdentity& identity, const Receipt& r) {
  StaticJsonDocument<240> doc;
  doc["id"] = r.id;
  doc["status"] = r.accepted ? "acknowledged" : "rejected";
  doc["message"] = r.accepted ? "Processed by ESP32" : "Rejected by ESP32 state, expiry or interlock";
  char json[220];
  serializeJson(doc, json, sizeof(json));
  const int code = cloudRequest(identity, "/ack", json, nullptr);
  return (code >= 200 && code < 300) || code == 409 || code == 404;
}

void cloudWorker(void*) {
  cloudSocket.setCACert(OYSTER_ROOT_CA);
  cloudSocket.setHandshakeTimeout(8);
  CloudIdentity identity{};
  Receipt recent[12]{};  // Server returns at most 10 pending commands, oldest first.
  size_t nextReceipt = 0;
  time_t bootTime = 0;
  uint32_t previousPoll = 0, retryAt = 0, backoffMs = 0;
  bool firstReport = true, waitingForLoop = false, waitingForAck = false;
  Receipt receipt{};
  char expectedId[37]{};
  for (;;) {
    vTaskDelay(pdMS_TO_TICKS(30));
    if (xQueueReceive(identities, &identity, 0) == pdPASS) {
      cloudSocket.stop();
      firstReport = true;
      backoffMs = 0;
      waitingForAck = waitingForLoop = false;
      memset(recent, 0, sizeof(recent));
      xQueueReset(remoteCommands);
      xQueueReset(receipts);
    }
    if (WiFi.status() != WL_CONNECTED) {
      if (cloudSocket.connected()) cloudSocket.stop();
      continue;
    }
    if (!identity.id[0] || !identity.token[0]) continue;
    const time_t now = time(nullptr);
    if (now < 1704067200) {
      static uint32_t lastClockLog = 0;
      if (millis() - lastClockLog > 10000) {
        Serial.println("Wi-Fi connected; waiting for NTP before verified TLS.");
        lastClockLog = millis();
      }
      continue;
    }
    if (!bootTime) bootTime = now - esp_timer_get_time() / 1000000;
    if (backoffMs && int32_t(millis() - retryAt) < 0) continue;
    bool ok = true;
    if (waitingForLoop) {
      if (xQueueReceive(receipts, &receipt, 0) != pdPASS || strcmp(expectedId, receipt.id)) continue;
      waitingForLoop = false;
      recent[nextReceipt] = receipt;
      nextReceipt = (nextReceipt + 1) % 12;
      waitingForAck = true;
    }
    const bool processingReceipt = waitingForAck;
    if (waitingForAck) {
      waitingForAck = !sendReceipt(identity, receipt);
      ok = !waitingForAck;
    }
    if (ok && !processingReceipt && !firstReport && millis() - previousPoll >= POLL_MS) {
      previousPoll = millis();
      RemoteCommand cmd{};
      bool found = false;
      if (!fetchCommand(identity, cmd, found)) ok = false;
      else if (found) {
        const Receipt* saved = nullptr;
        for (const auto& r : recent) if (!strcmp(r.id, cmd.id)) { saved = &r; break; }
        if (saved) {
          receipt = *saved;  // Lost response: send the original result without re-running the command.
          waitingForAck = true;
        } else if (cmd.created <= bootTime && strcmp(cmd.name, "STOP") && strcmp(cmd.name, "ALL_OFF")) {
          strlcpy(receipt.id, cmd.id, sizeof(receipt.id));
          receipt.accepted = false;  // Never start a new cycle from a pre-reboot command.
          waitingForAck = true;
        } else if (xQueueSend(remoteCommands, &cmd, 0) == pdPASS) {
          strlcpy(expectedId, cmd.id, sizeof(expectedId));
          waitingForLoop = true;
        }
      }
    }
    Report report{};
    if (!waitingForLoop && xQueueReceive(reports, &report, 0) == pdPASS && report.generation == identity.generation) {
      int code = cloudRequest(identity, "/telemetry", report.json, nullptr);
      if (code >= 200 && code < 300) {
        if (firstReport) Serial.printf("Cloud telemetry accepted (HTTP %d).\n", code);
        firstReport = false;
      } else ok = false;
    }
    if (ok) backoffMs = 0;
    else {
      backoffMs = backoffMs ? min(uint32_t(10000), backoffMs * 2) : 1000;
      retryAt = millis() + backoffMs;
    }
  }
}