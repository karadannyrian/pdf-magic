import { expect, it, vi } from "vitest";
import { compressUnderOneMiB, ONE_MIB } from "../lib/pdf/size-target";

it("rejects the exact byte boundary and stops at the first strictly smaller output", async () => {
  const encode = vi.fn()
    .mockResolvedValueOnce({byteLength: ONE_MIB + 1})
    .mockResolvedValueOnce({byteLength: ONE_MIB})
    .mockResolvedValueOnce({byteLength: ONE_MIB - 1});
  await expect(compressUnderOneMiB(encode, new AbortController().signal)).resolves.toEqual({
    output: {byteLength: ONE_MIB - 1},
  });
  expect(encode).toHaveBeenCalledTimes(3);
  expect(encode.mock.calls.map(([settings]) => settings.dpi)).toEqual([135, 105, 72]);
});

it("returns no downloadable output if nothing meets the cap", async () => {
  const encode = vi.fn()
    .mockResolvedValue({byteLength: ONE_MIB + 300})
    .mockResolvedValueOnce({byteLength: ONE_MIB + 1});
  await expect(compressUnderOneMiB(encode, new AbortController().signal)).resolves.toEqual({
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
  await expect(compressUnderOneMiB(encode, controller.signal)).rejects.toMatchObject({name: "AbortError"});
  expect(encode).toHaveBeenCalledTimes(1);
});
