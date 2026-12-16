// SPDX-License-Identifier: GPL-3.0-or-later
// Stream adapter for John-K/pspdecrypt. Only the Game Sharing payload
// is read. No PSP program is launched, and no decoded file is saved.
#include <cstdio>
#include <cstring>
#include <vector>
#include "PrxDecrypter.h"

int main() {
    std::vector<u8> input(8000000), output(input.size());
    size_t size = fread(input.data(), 1, input.size(), stdin);
    if (size < 336 || size >= input.size() || memcmp(input.data(), "~PSP", 4)) return 1;
    int length = pspDecryptPRX(input.data(), output.data(), size);
    if (length < 52 || size_t(length) > size || memcmp(output.data(), "\x7f" "ELF", 4)) return 2;
    return fwrite(output.data(), 1, length, stdout) == size_t(length) ? 0 : 3;
}
