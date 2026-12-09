import { afterAll } from "vitest";
import { settleBackgroundWork } from "@/lib/backgroundWork";

// Every test file waits for work the app started without awaiting (lib/backgroundWork.ts)
// before vitest tears it down, so a late dynamic import can't fail the run.
afterAll(settleBackgroundWork);
