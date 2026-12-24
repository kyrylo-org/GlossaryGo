import { afterEach, vi } from "vitest";
import type * as RaycastUtils from "@raycast/utils";
import { removeTemporaryDirectories } from "./glossary-test-utils";

vi.mock("@raycast/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof RaycastUtils>()),
  showFailureToast: vi.fn<() => Promise<void>>().mockResolvedValue(),
}));

afterEach(removeTemporaryDirectories);
