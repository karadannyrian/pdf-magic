import { expect, it, vi } from "vitest";
import { bytesFor, compressUnderLimit, targetsMB } from "../lib/pdf/size-target";

it.each(targetsMB)("stops at the first result strictly below %i MB", async target => {
  const limit = target * 1_000_000;
  expect(bytesFor(target)).toBe(limit);
  const encode = vi.fn()
    .mockResolvedValueOnce({byteLength: limit + 1})
    .mockResolvedValueOnce({byteLength: limit})
    .mockResolvedValueOnce({byteLength: limit - 1});
  await expect(compressUnderLimit(target, encode, new AbortController().signal)).resolves.toEqual({
    output: {byteLength: limit - 1},
  });
  expect(encode.mock.calls.map(([settings]) => settings.longEdge)).toEqual([1750, 1250, 990]);
});

it.each(targetsMB)("reports the smallest result when all passes miss %i MB", async target => {
  const limit = bytesFor(target);
  const encode = vi.fn()
    .mockResolvedValue({byteLength: limit + 300})
    .mockResolvedValueOnce({byteLength: limit + 1});
  await expect(compressUnderLimit(target, encode, new AbortController().signal)).resolves.toEqual({
    smallestBytes: limit + 1,
  });
  expect(encode.mock.calls.map(([settings]) => settings.quality)).toEqual([0.72, 0.42, 0.19, 0.16, 0.13, 0.12]);
});

it("does not finish or start another pass after cancellation", async () => {
  const controller = new AbortController();
  const encode = vi.fn(async () => {
    controller.abort();
    return {byteLength: 1};
  });
  await expect(compressUnderLimit(5, encode, controller.signal)).rejects.toMatchObject({name: "AbortError"});
  expect(encode).toHaveBeenCalledTimes(1);
});
