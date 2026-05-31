/*
  Column scroller: Implements three independent vertical tracks inside the Services section.
  - Uses transform: translateY for smooth GPU-accelerated animation
  - Uses requestAnimationFrame for per-column kinetic scrolling (wheel, trackpad, touch)
  - Prevents page scroll while interacting with a column
  - Provides easing, momentum and gentle edge resistance

  Exports: initServicesColumnScroller() -> call on client to initialize
*/

type ColState = {
  container: HTMLElement;
  track: HTMLElement;
  height: number;
  trackHeight: number;
  y: number; // current scroll offset (px)
  velocity: number;
  rafId: number | null;
  isPointerOver: boolean;
  isTouching: boolean;
  lastTouchY: number;
};

export function initServicesColumnScroller() {
  try {
    const containers = Array.from(document.querySelectorAll<HTMLElement>('.services-column'));
    if (!containers.length) return;

    const states: ColState[] = containers.map((container) => {
      const track = container.querySelector<HTMLElement>('.column-track')!;
      container.style.overflow = 'hidden';
      container.style.position = 'relative';
      track.style.willChange = 'transform';
      track.style.transform = 'translateY(0px)';
      return {
        container,
        track,
        height: container.clientHeight,
        trackHeight: track.scrollHeight,
        y: 0,
        velocity: 0,
        rafId: null,
        isPointerOver: false,
        isTouching: false,
        lastTouchY: 0,
      } as ColState;
    });

    // global flag to prevent page scroll while interacting
    let globalPointerOver = false;

    function preventPageScroll(e: WheelEvent | TouchEvent) {
      // Prevent default only when interacting with a column
      if (globalPointerOver) e.preventDefault();
    }

    // modern browsers allow passive: false only if added explicitly
    window.addEventListener('wheel', preventPageScroll, { passive: false });
    window.addEventListener('touchmove', preventPageScroll, { passive: false });

    // Resize handling
    const ro = new ResizeObserver(() => {
      states.forEach((s) => {
        s.height = s.container.clientHeight;
        s.trackHeight = s.track.scrollHeight;
        // clamp y if necessary
        const max = Math.max(0, s.trackHeight - s.height);
        if (s.y > max) s.y = max;
        applyTransform(s);
      });
    });
    states.forEach((s) => ro.observe(s.container));

    // Apply transform helper
    function applyTransform(s: ColState) {
      // clamp
      const max = Math.max(0, s.trackHeight - s.height);
      if (s.y < 0) s.y = s.y; // allow soft overscroll
      if (s.y > max) s.y = s.y; // allow soft overscroll
      s.track.style.transform = `translateY(${ -s.y }px)`;
    }

    // Start per-column RAF
    function startLoop(s: ColState) {
      if (s.rafId != null) return;
      const tick = () => {
        // physics parameters
        const friction = 0.92; // damping
        const edgeDamping = 0.15; // pullback strength

        // integrate
        s.y += s.velocity;
        // edge resistance (soft)
        const max = Math.max(0, s.trackHeight - s.height);
        if (s.y < 0) {
          const overshoot = -s.y;
          s.velocity += overshoot * edgeDamping;
        } else if (s.y > max) {
          const overshoot = s.y - max;
          s.velocity -= overshoot * edgeDamping;
        }

        s.velocity *= friction;

        // small threshold to stop
        if (Math.abs(s.velocity) < 0.02 && (s.y <= 0 || s.y >= max)) {
          s.velocity = 0;
          // snap back to bounds
          if (s.y < 0) s.y = 0;
          if (s.y > max) s.y = max;
        }

        applyTransform(s);
        s.rafId = requestAnimationFrame(tick);
      };
      s.rafId = requestAnimationFrame(tick);
    }

    function stopLoop(s: ColState) {
      if (s.rafId != null) cancelAnimationFrame(s.rafId);
      s.rafId = null;
    }

    // Event handlers per column
    states.forEach((s) => {
      const onEnter = () => {
        s.isPointerOver = true;
        globalPointerOver = true;
      };
      const onLeave = () => {
        s.isPointerOver = false;
        globalPointerOver = states.some((t) => t.isPointerOver || t.isTouching);
      };

      s.container.addEventListener('mouseenter', onEnter, { passive: true });
      s.container.addEventListener('mouseleave', onLeave, { passive: true });

      // Wheel / trackpad
      s.container.addEventListener('wheel', (ev: WheelEvent) => {
        // Only process when pointer is over this column
        if (!s.isPointerOver) return;
        ev.preventDefault();
        // deltaY varies; scale down for smooth feel
        const delta = ev.deltaY;
        // add velocity; invert sign so wheel down => positive y increases
        s.velocity += delta * 0.6;
        startLoop(s);
      }, { passive: false });

      // Touch handling for mobile
      s.container.addEventListener('touchstart', (ev: TouchEvent) => {
        s.isTouching = true;
        globalPointerOver = true;
        stopLoop(s);
        s.lastTouchY = ev.touches[0]?.clientY || 0;
      }, { passive: true });

      s.container.addEventListener('touchmove', (ev: TouchEvent) => {
        if (!s.isTouching) return;
        ev.preventDefault();
        const touchY = ev.touches[0]?.clientY || 0;
        const delta = s.lastTouchY - touchY;
        s.lastTouchY = touchY;
        // immediate velocity set from touch delta for a responsive feel
        s.velocity = delta;
        startLoop(s);
      }, { passive: false });

      s.container.addEventListener('touchend', () => {
        s.isTouching = false;
        globalPointerOver = states.some((t) => t.isPointerOver || t.isTouching);
      }, { passive: true });

      // Accessibility: keyboard arrows when focused
      s.container.setAttribute('tabindex', '0');
      s.container.addEventListener('focus', () => { s.container.classList.add('focused-column'); }, { passive: true });
      s.container.addEventListener('blur', () => { s.container.classList.remove('focused-column'); }, { passive: true });
      s.container.addEventListener('keydown', (ev: KeyboardEvent) => {
        if (ev.key === 'ArrowDown') { ev.preventDefault(); s.velocity += 30; startLoop(s); }
        if (ev.key === 'ArrowUp') { ev.preventDefault(); s.velocity -= 30; startLoop(s); }
      });

      // Initialize transform
      applyTransform(s);
    });

    // Cleanup helper (not exposed, but returned for possible teardown)
    return () => {
      window.removeEventListener('wheel', preventPageScroll as any);
      window.removeEventListener('touchmove', preventPageScroll as any);
      ro.disconnect();
      states.forEach((s) => {
        stopLoop(s);
      });
    };
  } catch (err) {
    // silent fail in SSR or unexpected environments
    console.warn('Column scroller init failed', err);
  }
}

export default initServicesColumnScroller;
