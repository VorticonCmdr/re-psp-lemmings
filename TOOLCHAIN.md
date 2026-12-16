# Lemmings PSP build identification

**European retail release UCES-00109.** The game code is **C++**. The strongest compiler attribution is **SN Systems SNC C/C++ for PSP** (`pspsnc`, part of ProDG). The **exact compiler version is unknown**. The game also includes **Lua 5.0.1** and C library code.

This identification concerns Team17’s PSP game. The modern asset viewer and its local decoding helper have separate build requirements in the [README](README.md).

## Evidence from the game

The primary source is `PSP_GAME/SYSDIR/BOOT.BIN` in the [audited ISO](AUDIT.md). Its SHA-256 is `0922eacfaa118247d9f4775dc944db19e8112713991308366450bb6283fc8835`. The decoded retail EBOOT.BIN matches it byte for byte. Offsets below are hexadecimal file offsets in BOOT.BIN, measured from zero.

| Finding | Evidence | Confidence |
| --- | --- | --- |
| Native C++ game code | 32 distinct `.cpp` filenames under the LemmingsPSP source directory. Examples include `LemmingsPSPApp.cpp` at `0x24A93E` and `GameLogic.cpp` at `0x24B83E`. C++ runtime diagnostics begin at `0x26BFA9`. | Confirmed |
| Target | The ELF header identifies a 32-bit little-endian MIPS binary. The PSP module name is `LemmingsPSP`. | Confirmed |
| SN Systems SNC | A populated `.cplinit` section with matching relocation entries appears in all four executables. The conventional `.ctors` section contains only the two boundary words. | High confidence |
| Embedded Lua 5.0.1 | The runtime identifies itself at `0x26E380`. A shared engine path ending in `lua5/src/LuaExtras.c` survives at `0x26D74D`. The three shared builds also contain the Lua 5.0.1 copyright string. | Confirmed runtime inclusion |
| Exact SNC revision, ProDG release, PSP SDK revision and C++ standard mode | No identifying version banner, producer metadata or build configuration was found for these. | Unresolved |

The game-specific source names distinguish C++ gameplay code from the mere presence of a linked C++ library. The surviving paths provide a lower bound on the number of source files. Lua's presence does not establish which game features used it. No standalone `.lua` files were found in the ISO or data.zip.

## Why SNC is the strongest match

[Retro Reversing’s technical description of ProDG for PSP](https://www.retroreversing.com/sn-systems-pro-dg-psp-sdk) identifies `.cplinit` as the mechanism `pspsnc` uses to run C++ global constructors. [Game Developer, January 2006, printed page 17](https://ubm-twvideo01.s3.amazonaws.com/o1/vault/GD_Mag_Archives/GDM_January_2006.pdf#page=19) independently documents SNC as part of the contemporary PSP toolchain.

In each executable, the section contains eight-byte entries followed by one zero entry. The associated `.rel.cplinit` table has one relocation per populated entry. Each first word is aligned and points into the code range. These checks distinguish an active initialization table from a section name alone.

| Executable | Offset of `.cplinit` | Bytes | Relocations | Distinct game `.cpp` names |
| --- | ---: | ---: | ---: | ---: |
| Retail BOOT.BIN | `0x296740` | 1,896 | 236 | 32 |
| Game Sharing 1 | `0x64DF40` | 1,688 | 210 | 24 |
| Game Sharing 2 | `0x633780` | 1,688 | 210 | 24 |
| Game Sharing 3 | `0x6037C0` | 1,688 | 210 | 24 |

Game Sharing offsets are relative to each decoded ELF. This signature supports a compiler family attribution for the game build. Separately compiled libraries could have used other tools.

## Which version numbers survived?

| Value | What it identifies | Location |
| --- | --- | --- |
| `5.0.1` | Embedded Lua runtime | BOOT.BIN at `0x26E380` |
| `LMPSP.3.212.024` | The component labeled `Unity III` alongside SceRT and online service messages | BOOT.BIN at `0x267AFD` and `0x267B30` |
| `Jan 12 2006`, `09:29:12`, `Release` | Build stamp in that component’s banner. The timezone and final game link time are unknown. | BOOT.BIN at `0x267B64`, `0x267B70`, `0x267B7C` |
| `1.00` | Disc version | PSP_GAME/PARAM.SFO, `DISC_VERSION` |
| `2.60` | PSP system software requirement | PSP_GAME/PARAM.SFO, `PSP_SYSTEM_VER` |

None of these values identifies the compiler revision. All four executables lack `.comment` and `.debug_info`. The retail symbol table contains only the null entry, and the shared executables have no symbol table. A precise compiler revision would require additional evidence such as a contemporary build log, a versioned compiler path, or an original object file retaining compiler identification.

## Reproduce the checks

Run these commands from the project root with the original disc present.

```sh
npm run toolchain
npm run audit
```

[The toolchain check](scripts/toolchain.mjs) reads the ELF tables and scans for source paths, runtime markers and compiler banners. It prints each executable’s hash and offsets. Without the [Game Sharing reader](README.md#run), it reports the retail executable alone. Install the reader with `npm run setup:share` for the other three executables and the complete audit. No game code is executed.
