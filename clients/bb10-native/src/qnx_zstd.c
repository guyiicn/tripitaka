/* QNX's ARM GCC 4.6 folded ZSTD_memcpy's eight-byte store to STRD even
 * when FSE's spread cursor was unaligned (SIGBUS on Passport). Override
 * only zstd's common memory helpers, without modifying vendored source. */
#include <limits.h>
#include <stddef.h>
#include <stdint.h>
#include <string.h>
static void *tripitaka_copy(void *d, const void *s, size_t n)
{
    if ((((uintptr_t)d | (uintptr_t)s) & 7U) == 0) return memcpy(d,s,n);
    volatile unsigned char *dest = d;
    const volatile unsigned char *src = s;
    while (n--) *dest++ = *src++;
    return d;
}
#define ZSTD_DEPS_COMMON
#define ZSTD_memcpy(d,s,n) tripitaka_copy((d),(s),(n))
#define ZSTD_memmove(d,s,n) memmove((d),(s),(n))
#define ZSTD_memset(d,v,n) memset((d),(v),(n))
#include "zstddeclib.c"
