// SPDX-License-Identifier: GPL-3.0-or-later
// Memory-only adapter for John-K/pspdecrypt. Never execute the PSP program.
#include <cstdio>
#include <cstring>
#include "PrxDecrypter.h"

static u8 input[8000000], output[sizeof(input)];

static int decode(size_t size) {
    if (size < 336 || size >= sizeof(input) || memcmp(input, "~PSP", 4)) return 0;
    int length = pspDecryptPRX(input, output, size);
    if (length < 52 || size_t(length) > size || memcmp(output, "\x7f" "ELF", 4)) return 0;
    return length;
}

#ifdef __wasm__
extern "C" {
    __attribute__((export_name("input"))) u8 *input_buffer() { return input; }
    __attribute__((export_name("output"))) u8 *output_buffer() { return output; }
    __attribute__((export_name("decode"))) int read_package(size_t size) { return decode(size); }
}
#else
int main() {
    int length = decode(fread(input, 1, sizeof(input), stdin));
    if (!length) return 1;
    return fwrite(output, 1, length, stdout) == size_t(length) ? 0 : 3;
}
#endif
