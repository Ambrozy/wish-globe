import { mountWishGlobe } from "../../src/wish-globe";
import { wishes } from "../../src/wishes";

const root = document.querySelector<HTMLElement>('[data-testid="wish-globe"]');
if (!root) throw new Error("Не найдена разметка тестовой сцены");

const randomValues = [1 - Number.EPSILON, 0];
let draw = 0;
mountWishGlobe(root, {
  wishes,
  random: () => {
    const value = randomValues[draw++];
    if (value === undefined) throw new Error("Лишний выбор пожелания");
    return value;
  },
});
