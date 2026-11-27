# StillHot API reference

Generated from [`openapi.json`](openapi.json) by `scripts/gen_api_docs.py` (`make openapi`).
Interactive docs: run the backend and open http://localhost:8000/docs.

Authentication: `Authorization: Bearer <token>` from `POST /api/auth/login`, or a simulator sandbox token from
`POST /api/sim/sessions`. Devices use `Authorization: Device <token>` on `POST /api/ingest`. Every household route
is scoped to the caller's membership and returns 404 for anything else.

Live feed: `WS /ws/households/{id}?token=...` sends `device_state`, `device`, `event`, `alert`, `notification`, `ping`.

## alerts

| Method | Path | Summary | Body | Response | Query |
| --- | --- | --- | --- | --- | --- |
| GET | `/api/alerts/{alert_id}` | Get Alert |  | `AlertOut` |  |
| POST | `/api/alerts/{alert_id}/acknowledge` | Acknowledge | `AckIn` | `AlertOut` |  |
| POST | `/api/alerts/{alert_id}/feedback` | Feedback | `FeedbackIn` | `FeedbackOut` |  |
| GET | `/api/households/{household_id}/alerts` | List Alerts |  | list of `AlertOut` | status, limit |
| GET | `/api/households/{household_id}/deliveries` | List Deliveries |  | list of `DeliveryOut` | alert_id, limit |

## auth

| Method | Path | Summary | Body | Response | Query |
| --- | --- | --- | --- | --- | --- |
| POST | `/api/auth/login` | Login | `LoginIn` | `TokenOut` |  |
| GET | `/api/auth/me` | Me |  | `UserOut` |  |

## devices

| Method | Path | Summary | Body | Response | Query |
| --- | --- | --- | --- | --- | --- |
| POST | `/api/devices/claim` | Claim Device | `ClaimIn` | `DeviceOut` |  |
| GET | `/api/devices/{device_id}` | Get Device |  | `DeviceOut` |  |
| PATCH | `/api/devices/{device_id}` | Update Device | `DevicePatch` | `DeviceOut` |  |
| POST | `/api/devices/{device_id}/test-alert` | Test Alert |  | `TestAlertOut` |  |
| GET | `/api/households/{household_id}/devices` | List Devices |  | list of `DeviceOut` |  |
| POST | `/api/ingest` | Ingest Http | `IngestIn` | `IngestOut` |  |
| GET | `/api/push/vapid-public-key` | Vapid Public Key |  | object |  |

## events

| Method | Path | Summary | Body | Response | Query |
| --- | --- | --- | --- | --- | --- |
| GET | `/api/households/{household_id}/events` | List Events |  | list of `EventOut` | limit, before_id |

## households

| Method | Path | Summary | Body | Response | Query |
| --- | --- | --- | --- | --- | --- |
| GET | `/api/households` | List Households |  | list of `HouseholdOut` |  |
| POST | `/api/households` | Create Household | `HouseholdIn` | `HouseholdOut` |  |
| GET | `/api/households/{household_id}` | Get Household |  | `HouseholdOut` |  |
| PATCH | `/api/households/{household_id}` | Update Household | `HouseholdPatch` | `HouseholdOut` |  |
| GET | `/api/households/{household_id}/consent` | Get Consent |  | `ConsentOut` or null |  |
| POST | `/api/households/{household_id}/consent` | Record Consent | `ConsentIn` | `ConsentOut` |  |
| GET | `/api/households/{household_id}/members` | List Members |  | list of `MemberOut` |  |
| POST | `/api/households/{household_id}/members` | Add Member | `MemberIn` | `MemberOut` |  |
| PUT | `/api/households/{household_id}/members/order` | Reorder Members | `ReorderIn` | list of `MemberOut` |  |
| DELETE | `/api/households/{household_id}/members/{member_id}` | Remove Member |  |  |  |
| PATCH | `/api/households/{household_id}/members/{member_id}` | Update Member | `MemberPatch` | `MemberOut` |  |
| POST | `/api/households/{household_id}/push-subscriptions` | Add Push Subscription | `PushSubscriptionIn` | object |  |
| GET | `/api/households/{household_id}/summary/weekly` | Get Weekly Summary |  | `WeeklySummaryOut` |  |

## meta

| Method | Path | Summary | Body | Response | Query |
| --- | --- | --- | --- | --- | --- |
| GET | `/api/privacy` | Privacy |  | object |  |
| GET | `/healthz` | Healthz |  | object |  |

## simulator

| Method | Path | Summary | Body | Response | Query |
| --- | --- | --- | --- | --- | --- |
| POST | `/api/sim/devices` | Create Sim Device | `SimDeviceIn` | `SimDeviceOut` |  |
| GET | `/api/sim/devices/{device_id}` | Get Sim Device |  | `SimDeviceOut` |  |
| POST | `/api/sim/devices/{device_id}/reset` | Reset Device |  | `SimDeviceOut` |  |
| POST | `/api/sim/devices/{device_id}/samples` | Push Sample | `SimSampleIn` | `DetectorOutput` |  |
| POST | `/api/sim/devices/{device_id}/scenario` | Run Scenario | `SimScenarioIn` | `SimDeviceOut` |  |
| POST | `/api/sim/factory` | Factory Device |  | `FactoryDeviceOut` |  |
| GET | `/api/sim/households/{household_id}/devices` | List Sim Devices |  | list of `SimDeviceOut` |  |
| GET | `/api/sim/scenarios` | Scenarios |  | list of `ScenarioOut` |  |
| GET | `/api/sim/scenarios/{scenario_id}` | Scenario |  | object |  |
| POST | `/api/sim/sessions` | Create Session |  | `SimSessionOut` |  |
| GET | `/api/sim/time-scale` | Get Time Scale |  | `SimTimeScaleIn` |  |
| PUT | `/api/sim/time-scale` | Set Time Scale | `SimTimeScaleIn` | `SimTimeScaleIn` |  |

## Schemas

- **AckIn**: `kind`, `member_id`
- **AlertOut**: `id`, `household_id`, `device_id`, `status`, `opened_at`, `highest_step`, `acknowledged_at`, `acknowledged_by_member_id`, `ack_kind`, `resolved_at`, `resolved_by`, `rearm_count`, `headline`
- **ClaimIn**: `claim_code`, `household_id`, `name`
- **ConsentIn**: `parent_name`, `method`, `notes`, `confirm_explained`
- **ConsentOut**: `id`, `household_id`, `parent_name`, `method`, `consented_at`, `notes`
- **DeliveryOut**: `id`, `alert_id`, `member_id`, `step`, `channel`, `urgent`, `title`, `body`, `status`, `status_reason`, `due_at`, `sent_at`, `late`
- **DetectorOutput**: `t`, `state`, `inner`, `hot`, `cooling`, `slope`, `absent_s`, `events`, `actions`, `next_step`
- **DeviceEventIn**: `boot_id`, `seq`, `t`, `kind`, `type`, `state`, `queued`, `data`
- **DeviceOut**: `id`, `serial`, `household_id`, `name`, `connectivity`, `power`, `firmware_version`, `simulated`, `state`, `status`, `status_label`, `surface_c`, `ambient_c`, `battery_pct`, `online`, `last_seen_at`, `mount_height_cm`, `mount_angle_deg`
- **DevicePatch**: `name`, `mount_height_cm`, `mount_angle_deg`
- **EventOut**: `id`, `household_id`, `device_id`, `alert_id`, `ts`, `kind`, `severity`, `text`, `data`
- **FactoryDeviceOut**: `serial`, `claim_code`, `qr_payload`, `simulated`
- **FeedbackIn**: `label`, `note`
- **FeedbackOut**: `id`, `alert_id`, `label`, `note`, `created_at`
- **HTTPValidationError**: `detail`
- **HouseholdIn**: `name`, `parent_label`, `parent_name`, `timezone`
- **HouseholdOut**: `id`, `name`, `parent_label`, `parent_name`, `timezone`, `plan`, `weekly_summary_day`, `sandbox`, `consent_recorded`, `status`
- **HouseholdPatch**: `name`, `parent_label`, `parent_name`, `timezone`, `plan`, `weekly_summary_day`
- **IngestIn**: `telemetry`, `events`, `status`
- **IngestOut**: `accepted_events`, `commands`
- **LoginIn**: `email`, `password`
- **MemberIn**: `display_name`, `role`, `relationship`, `email`, `phone`, `receives_alerts`, `quiet_start`, `quiet_end`, `weekly_summary`
- **MemberOut**: `id`, `household_id`, `user_id`, `display_name`, `role`, `relationship`, `email`, `phone`, `escalation_order`, `receives_alerts`, `quiet_start`, `quiet_end`, `weekly_summary`
- **MemberPatch**: `display_name`, `role`, `relationship`, `email`, `phone`, `receives_alerts`, `quiet_start`, `quiet_end`, `weekly_summary`
- **PushSubscriptionIn**: `member_id`, `endpoint`, `p256dh`, `auth`
- **ReorderIn**: `member_ids`
- **ScenarioOut**: `id`, `title`, `summary`, `stove`
- **SimDeviceIn**: `household_id`, `name`, `scenario`, `loop`
- **SimDeviceOut**: `device_id`, `household_id`, `mode`, `scenario`, `loop`, `sim_t`, `state`
- **SimSampleIn**: `t`, `surface_c`, `ambient_c`, `presence`, `button`, `link_up`, `command`
- **SimScenarioIn**: `scenario`, `loop`
- **SimSessionOut**: `token`, `household_id`, `device_id`, `expires_in_s`
- **SimTimeScaleIn**: `time_scale`
- **TelemetryIn**: `seq`, `t`, `surface_c`, `ambient_c`, `presence`, `button`, `state`, `absent_s`, `slope`, `battery_pct`
- **TestAlertOut**: `queued`, `recipients`, `recipient_names`
- **TokenOut**: `access_token`, `token_type`
- **UserOut**: `id`, `email`, `name`
- **ValidationError**: `loc`, `msg`, `type`, `input`, `ctx`
- **WeeklySummaryOut**: `household_id`, `period_start`, `period_end`, `cooking_sessions`, `attended_sessions`, `chimes`, `family_alerts`, `resolved_by`, `false_alarms`, `device_offline_events`, `headline`, `body`
