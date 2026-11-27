"""Wi-Fi station helper (MicroPython `network`)."""


def connect(ssid, password, timeout_s=15, network_mod=None, sleep=None):
    if network_mod is None:
        import network as network_mod  # type: ignore
    if sleep is None:
        from time import sleep  # noqa: F811
    wlan = network_mod.WLAN(network_mod.STA_IF)
    wlan.active(True)
    if wlan.isconnected():
        return wlan
    wlan.connect(ssid, password)
    for _ in range(timeout_s * 4):
        if wlan.isconnected():
            return wlan
        sleep(0.25)
    return None
