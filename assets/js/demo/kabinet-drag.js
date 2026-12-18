const HOLD_MS = 300;
const TOUCH_SLOP = 6;
const MOUSE_SLOP = 4;
const EDGE = 44;

export function bindBoardDrag(board, moveOrder) {
  let gesture;
  let frame;

  function columnAt(x, y) {
    const column = document.elementFromPoint(x, y)?.closest("[data-column]");
    return column && board.contains(column) ? column : null;
  }

  function markTarget() {
    const target = columnAt(gesture.x, gesture.y);
    if (target === gesture.target) return;
    gesture.target?.classList.remove("is-target");
    gesture.target = target;
    if (target?.dataset.column !== gesture.source) target?.classList.add("is-target");
  }

  function autoscroll() {
    const { left, right, top, bottom } = board.getBoundingClientRect();
    const { x, y } = gesture;
    if (y < top || y > bottom) return;
    const proximity = Math.max(0, EDGE - Math.min(x - left, right - x));
    if (!proximity) return;
    const direction = x < (left + right) / 2 ? -1 : 1;
    const previous = board.scrollLeft;
    board.scrollLeft += direction * Math.min(16, Math.ceil(proximity / 3));
    if (board.scrollLeft !== previous) {
      markTarget();
      frame = requestAnimationFrame(autoscroll);
    }
  }

  function positionGhost() {
    const { x, y, offsetX, offsetY, width } = gesture;
    const left = Math.max(0, Math.min(x - offsetX, window.innerWidth - width));
    gesture.ghost.style.transform = `translate(${left}px, ${y - offsetY}px)`;
  }

  function grab() {
    board.setPointerCapture(gesture.id);
    const rect = gesture.card.getBoundingClientRect();
    gesture.offsetX = gesture.startX - rect.left;
    gesture.offsetY = gesture.startY - rect.top;
    gesture.width = rect.width;
    const ghost = gesture.card.cloneNode(true);
    ghost.classList.add("kabinet-board-ghost");
    ghost.removeAttribute("href");
    ghost.setAttribute("aria-hidden", "true");
    ghost.style.width = `${rect.width}px`;
    gesture.ghost = ghost;
    document.body.append(ghost);
    positionGhost();
    gesture.card.classList.add("is-held");
    board.classList.add("is-dragging");
  }

  function cancel() {
    if (!gesture) return;
    const { id, timer, card, ghost, target } = gesture;
    gesture = null;
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    if (!ghost) return;
    ghost.remove();
    card.classList.remove("is-held");
    target?.classList.remove("is-target");
    board.classList.remove("is-dragging");
    if (board.hasPointerCapture(id)) board.releasePointerCapture(id);
  }

  board.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    const card = event.target.closest("a[data-number]");
    if (!card || gesture) return;
    const touch = event.pointerType === "touch";
    gesture = {
      id: event.pointerId, card, touch, source: card.closest("[data-column]").dataset.column,
      x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY,
    };
    if (touch) gesture.timer = setTimeout(grab, HOLD_MS);
  });

  window.addEventListener("pointermove", event => {
    if (gesture?.id !== event.pointerId) return;
    gesture.x = event.clientX;
    gesture.y = event.clientY;
    const distance = Math.hypot(gesture.x - gesture.startX, gesture.y - gesture.startY);
    if (!gesture.ghost) {
      if (gesture.touch) {
        if (distance > TOUCH_SLOP) cancel();
        return;
      }
      if (distance < MOUSE_SLOP) return;
      grab();
    }
    positionGhost();
    markTarget();
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(autoscroll);
  });

  window.addEventListener("pointerup", event => {
    if (gesture?.id !== event.pointerId) return;
    const { card, source, ghost } = gesture;
    const target = ghost && columnAt(event.clientX, event.clientY)?.dataset.column;
    cancel();
    if (target && target !== source) moveOrder(Number(card.dataset.number), target);
  });

  window.addEventListener("pointercancel", event => {
    if (gesture?.id === event.pointerId) cancel();
  });
  board.addEventListener("lostpointercapture", event => {
    if (event.target === board && gesture?.id === event.pointerId) cancel();
  });
  window.addEventListener("blur", cancel);

  // touch-action определяется в начале жеста. После удержания отменяем
  // нативную прокрутку здесь, а само перетаскивание ведём через Pointer Events.
  board.addEventListener("touchmove", event => {
    if (gesture?.touch && gesture.ghost && event.cancelable) event.preventDefault();
  }, { passive: false });
  board.addEventListener("contextmenu", event => {
    if (gesture?.touch || event.pointerType === "touch") event.preventDefault();
  });

  return cancel;
}
