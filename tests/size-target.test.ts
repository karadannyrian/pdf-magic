import { expect, it, vi } from "vitest";
import { compressUnderLimit, FIVE_MB, ONE_MIB } from "../lib/pdf/size-target";

it("rejects the exact byte boundary and stops at the first strictly smaller output", async () => {
  const encode = vi.fn()
    .mockResolvedValueOnce({byteLength: ONE_MIB + 1})
    .mockResolvedValueOnce({byteLength: ONE_MIB})
    .mockResolvedValueOnce({byteLength: ONE_MIB - 1});
  await expect(compressUnderLimit(ONE_MIB, encode, new AbortController().signal)).resolves.toEqual({
    output: {byteLength: ONE_MIB - 1},
  });
  expect(encode).toHaveBeenCalledTimes(3);
  expect(encode.mock.calls.map(([settings]) => settings.dpi)).toEqual([135, 105, 72]);
});

it("returns no downloadable output if nothing meets the cap", async () => {
  const encode = vi.fn()
    .mockResolvedValue({byteLength: ONE_MIB + 300})
    .mockResolvedValueOnce({byteLength: ONE_MIB + 1});
  await expect(compressUnderLimit(ONE_MIB, encode, new AbortController().signal)).resolves.toEqual({
    smallestBytes: ONE_MIB + 1,
  });
  expect(encode).toHaveBeenCalledTimes(5);
});

it("does not finish or start another pass after cancellation", async () => {
  const controller = new AbortController();
  const encode = vi.fn(async () => {
    controller.abort();
    return {byteLength: ONE_MIB - 1};
  });
  await expect(compressUnderLimit(ONE_MIB, encode, controller.signal)).rejects.toMatchObject({name: "AbortError"});
  expect(encode).toHaveBeenCalledTimes(1);
});

it("uses decimal megabytes and reduces the color resolution until strictly below 5 MB", async () => {
  const encode = vi.fn()
    .mockResolvedValueOnce({byteLength: 5_000_000})
    .mockResolvedValueOnce({byteLength: 4_999_999});
  await expect(compressUnderLimit(FIVE_MB, encode, new AbortController().signal)).resolves.toEqual({
    output: {byteLength: 4_999_999},
  });
  expect(encode.mock.calls[1][0].longEdge).toBeLessThan(encode.mock.calls[0][0].longEdge);
});
