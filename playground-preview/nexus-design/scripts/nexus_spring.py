#!/usr/bin/env python3
"""Spring math shared by build_tokens.py and the tests.

Parameterisation follows SwiftUI `Spring(duration:bounce:)`. The mapping below
reproduces Apple's documented example exactly:
    Spring(duration: 0.5, bounce: 0.3) -> mass 1.0, stiffness 157.9, damping 17.6
    Spring(mass: 1, stiffness: 100, damping: 10) -> duration 0.63, bounce 0.5
(https://developer.apple.com/documentation/swiftui/spring)

    omega0    = 2*pi / duration            (undamped angular frequency, mass = 1)
    stiffness = omega0**2
    zeta      = 1 - bounce                 (bounce in [0, 1))
    damping   = 2 * zeta * omega0 = 4*pi*(1 - bounce)/duration

Negative bounce (overdamped) is intentionally unsupported here because Apple
does not document its exact mapping.

CLI:  python3 scripts/nexus_spring.py 0.5 0.3      -> prints stiffness/damping + CSS linear()
"""
from __future__ import annotations

import math
import sys


def spring_params(duration: float, bounce: float) -> dict:
    if duration <= 0:
        raise ValueError("duration must be > 0")
    if not 0.0 <= bounce < 1.0:
        raise ValueError("bounce must be in [0, 1); overdamped springs are not supported")
    w0 = 2 * math.pi / duration
    zeta = 1.0 - bounce
    return {"mass": 1.0, "stiffness": w0 * w0, "damping": 2 * zeta * w0, "omega0": w0, "zeta": zeta}


def position(t: float, duration: float, bounce: float) -> float:
    """Unit step response (0 -> 1) at time t, starting at rest."""
    p = spring_params(duration, bounce)
    w0, z = p["omega0"], p["zeta"]
    if t <= 0:
        return 0.0
    if abs(1 - z) < 1e-9:  # critically damped
        return 1 - (1 + w0 * t) * math.exp(-w0 * t)
    wd = w0 * math.sqrt(1 - z * z)
    return 1 - math.exp(-z * w0 * t) * (math.cos(wd * t) + (z * w0 / wd) * math.sin(wd * t))


def settle_time(duration: float, bounce: float, eps: float = 0.001, horizon: float = 10.0) -> float:
    """Time after which |x(t) - 1| stays below eps.

    Uses the analytic decay envelope as a guaranteed upper bound, then scans backwards
    at 1 ms to find the last exceedance. Raises if the bound exceeds `horizon`.
    """
    p = spring_params(duration, bounce)
    w0, z = p["omega0"], p["zeta"]
    if abs(1 - z) < 1e-9:
        t_env = 0.0  # (1 + w t) e^{-w t} is monotone decreasing: search forward
        while (1 + w0 * t_env) * math.exp(-w0 * t_env) >= eps:
            t_env += 0.001
            if t_env > horizon:
                raise ValueError("spring does not settle within horizon")
    else:
        # |x-1| <= e^{-z w0 t} / sqrt(1 - z^2)
        t_env = math.log(1.0 / (eps * math.sqrt(1 - z * z))) / (z * w0)
        if t_env > horizon:
            raise ValueError(f"spring needs {t_env:.2f}s to settle (> horizon {horizon}s); lower the bounce")
    # integer milliseconds avoid float drift: the returned time is guaranteed below eps at 1 ms resolution
    n = math.ceil(t_env * 1000)
    while n > 0 and abs(position((n - 1) / 1000, duration, bounce) - 1) < eps:
        n -= 1
    return n / 1000


def css_linear(duration: float, bounce: float, points: int = 0) -> tuple[str, int]:
    """Return (CSS linear() easing, total ms). Samples the spring until it settles.

    points=0 chooses the stop count from the oscillation period (>= 12 stops per period, min 32).
    """
    total = settle_time(duration, bounce)
    if points <= 0:
        period = duration  # damped period ~ duration / sqrt(1 - zeta^2) >= duration
        points = max(32, min(200, int(math.ceil(12 * total / period))))
    stops = []
    for i in range(points + 1):
        f = i / points
        x = position(f * total, duration, bounce)
        if i == points:
            x = 1.0
        stops.append(f"{x:.4f}".rstrip("0").rstrip(".") if x not in (0.0, 1.0) else str(int(x)))
    body = ", ".join(stops)
    return f"linear({body})", int(round(total * 1000))


if __name__ == "__main__":
    d = float(sys.argv[1]) if len(sys.argv) > 1 else 0.5
    b = float(sys.argv[2]) if len(sys.argv) > 2 else 0.0
    p = spring_params(d, b)
    easing, ms = css_linear(d, b)
    print(f"stiffness={p['stiffness']:.1f} damping={p['damping']:.1f} settle={ms}ms")
    print(f"transition-duration: {ms}ms; transition-timing-function: {easing};")
