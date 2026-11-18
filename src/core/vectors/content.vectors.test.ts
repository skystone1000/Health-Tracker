import { describe, it } from "vitest";
import { EIGHT_LIMBS, YOGA_STYLE_INFO } from "../yoga/styles";
import { YOGA_THEORY } from "../yoga/theory";
import { writeSeedFile } from "./write";

describe("content export", () => {
  it("yoga-content.json (theory, styles, eight limbs) for the Android seed", () => {
    writeSeedFile("yoga-content.json", {
      theory: YOGA_THEORY,
      styles: YOGA_STYLE_INFO,
      eightLimbs: EIGHT_LIMBS,
    });
  });
});
