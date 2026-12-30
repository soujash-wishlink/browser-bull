// The small cards of the Developer group. A click opens the details of a card below all of
// them, and closes those of the card that was open.
let openOne = null;

export function setUpCard(button, box, { onOpen = () => {}, onClose = () => {} } = {}) {
  const card = {
    show(isOpen) {
      if (isOpen === !box.hidden) return;
      if (isOpen) openOne?.show(false);
      openOne = isOpen ? card : null;
      box.hidden = !isOpen;
      button.setAttribute("aria-expanded", isOpen);
      if (isOpen) onOpen();
      else onClose();
    },
    toggle: () => card.show(box.hidden),
  };
  button.setAttribute("aria-expanded", false);
  return card;
}
