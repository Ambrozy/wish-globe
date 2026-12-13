import { mountWishGlobe } from "../../src/wish-globe";
import { wishes } from "./wishes";

const root = document.querySelector<HTMLElement>('[data-testid="wish-globe"]');
if (!root) throw new Error("Не найдена разметка тестовой сцены");

const randomValues = [0.9995, 0.0005];
let draw = 0;
mountWishGlobe(root, {
  wishes,
  random: () => {
    const value = randomValues[draw++];
    if (value === undefined) throw new Error("Лишний выбор пожелания");
    return value;
  },
});
root.dataset.mounted = "true";
