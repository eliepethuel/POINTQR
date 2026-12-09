from types import SimpleNamespace

import pytest

from apps.attendance.services import PhoneScan, Refusal, _check_location


def test_rejects_location_accuracy_worse_than_site_radius():
    site = SimpleNamespace(latitude=5.0, longitude=-4.0, radius_m=150)
    scan = PhoneScan(
        token="token",
        device_id="device",
        latitude=5.0,
        longitude=-4.0,
        accuracy_m=151,
    )

    with pytest.raises(Refusal) as exc_info:
        _check_location(site, scan, {}, [])

    assert exc_info.value.code == "LOCATION_ACCURACY_LOW"


def test_accepts_location_accuracy_at_site_radius():
    site = SimpleNamespace(latitude=5.0, longitude=-4.0, radius_m=150)
    scan = PhoneScan(
        token="token",
        device_id="device",
        latitude=5.0,
        longitude=-4.0,
        accuracy_m=150,
    )

    _check_location(site, scan, {}, [])
