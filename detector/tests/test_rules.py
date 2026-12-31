import hashlib
import hmac

from fenceline.passes import is_valid
from fenceline.tracker import Detection, Tracker, overlap
from fenceline.zone import ZoneWatcher, feet, inside

SQUARE = [(0.2, 0.2), (0.8, 0.2), (0.8, 0.8), (0.2, 0.8)]
ARROW = [(0.0, 0.0), (1.0, 0.5), (0.0, 1.0), (0.4, 0.5)]  # has a notch cut into its left side


def test_inside_a_square():
    assert inside((0.5, 0.5), SQUARE)
    assert not inside((0.1, 0.5), SQUARE)
    assert not inside((0.9, 0.5), SQUARE)
    assert not inside((0.5, 0.95), SQUARE)


def test_the_notch_of_an_arrow_is_outside():
    assert inside((0.6, 0.5), ARROW)
    assert not inside((0.2, 0.5), ARROW)


def test_an_unfinished_zone_contains_nothing():
    assert not inside((0.5, 0.5), [])
    assert not inside((0.5, 0.5), SQUARE[:2])


def test_a_tall_person_behind_the_zone_is_not_in_it():
    head_in_zone_feet_below = (0.4, 0.5, 0.6, 0.95)
    assert not inside(feet(head_in_zone_feet_below), SQUARE)


def visits(pattern: str) -> int:
    """'.' is a frame outside, 'x' a frame inside. Counts the alerts."""
    watcher = ZoneWatcher(confirm=3)
    return sum(watcher.update(1, frame == "x") for frame in pattern)


def test_one_visit_is_one_alert():
    assert visits("...xxxxxxxxxx...") == 1


def test_jitter_on_the_line_raises_nothing():
    assert visits(".x.xx.x.xx.x.") == 0


def test_a_flicker_inside_does_not_raise_a_second_alert():
    assert visits("xxxxx.xxxxx..xxxx") == 1


def test_leaving_and_coming_back_is_a_second_visit():
    assert visits("xxxxx.....xxxxx") == 2


def test_two_people_are_counted_apart():
    watcher = ZoneWatcher(confirm=2)
    alerts = [watcher.update(person, True) for _ in range(3) for person in (1, 2)]
    assert sum(alerts) == 2


def at(x: float, label: str = "person") -> Detection:
    return Detection((x, 0.4, x + 0.1, 0.8), label, 0.9)


def test_a_walking_person_keeps_their_number():
    tracker = Tracker()
    ids = {tracker.update([at(0.1 + i * 0.03)])[0].id for i in range(10)}
    assert ids == {1}


def test_a_person_hidden_for_a_moment_keeps_their_number():
    tracker = Tracker(max_missed=3)
    tracker.update([at(0.1)])
    for _ in range(3):
        assert tracker.update([]) == []
    assert tracker.update([at(0.12)])[0].id == 1


def test_a_person_gone_too_long_gets_a_new_number():
    tracker = Tracker(max_missed=3)
    tracker.update([at(0.1)])
    for _ in range(4):
        tracker.update([])
    assert tracker.update([at(0.1)])[0].id == 2


def test_a_person_never_becomes_a_car():
    tracker = Tracker()
    tracker.update([at(0.1)])
    assert tracker.update([at(0.1, "car")])[0].id == 2


def test_overlap():
    assert overlap((0, 0, 1, 1), (0, 0, 1, 1)) == 1
    assert overlap((0, 0, 1, 1), (2, 2, 3, 3)) == 0


def sign(expiry: str, secret: str) -> str:
    return f"{expiry}.{hmac.new(secret.encode(), expiry.encode(), hashlib.sha256).hexdigest()}"


def test_stream_passes():
    good = "1000.915a6547f63136914911a498d0a8e18869c29b2ede913579e8125a336d6b7543"  # the exact pass web/src/lib/rules.test.ts makes
    assert is_valid(good, "secret", now=999)
    assert not is_valid(good, "secret", now=1000)  # expired
    assert not is_valid(good, "another", now=999)
    assert not is_valid("9999" + good[4:], "secret", now=999)  # expiry changed by hand
    for junk in ("", ".", "abc", "1000", "1000.é", "²." + good[5:]):
        assert not is_valid(junk, "secret", now=999)


def test_a_drone_is_sure_only_after_four_looks_at_the_same_person():
    from fenceline.drone import Lookout

    person = Detection((0.4, 0.4, 0.5, 0.7), "person", 0.9)
    car = Detection((0.1, 0.1, 0.3, 0.2), "car", 0.9)
    lookout = Lookout()
    assert [lookout.update([person, car])[1] for _ in range(4)] == [0, 0, 0, 1]
    assert lookout.update([])[1] == 0  # out of sight is not seen
