import { mountWishGlobe } from "./wish-globe";
import { wishes } from "./wishes";

const root = document.querySelector("main")!;
mountWishGlobe(root, { wishes });
