#ifndef ANTIREA_H
#define ANTIREA_H

/*
 * Default, unprotected spellings. Source-stage transforms enable the
 * ANTIREA_* defines below; samples opt in by calling these macros in the
 * functions that carry their role anchors.
 */

#define ANTIREA_STR(s) (s)

#ifndef ANTIREA_SEED
#define ANTIREA_SEED 0
#endif

/* Junk bytes: a branch over non-code bytes, executed once per use. */
#ifdef ANTIREA_JUNK
#if defined(__aarch64__)
#define ANTIREA_JUNK() \
  __asm__ __volatile__("b 1f\n.byte 0xff,0xff,0xff,0xff,0xff,0xff,0xff,0xff\n1:\n")
#elif defined(__x86_64__) || defined(__i386__)
#define ANTIREA_JUNK() \
  __asm__ __volatile__("jmp 1f\n.byte 0xff,0xff,0xff,0xff,0xff,0xff,0xff,0xff\n1:\n")
#else
#define ANTIREA_JUNK() ((void)0)
#endif
#else
#define ANTIREA_JUNK() ((void)0)
#endif

/* Opaque predicate: a volatile-dependent branch the optimizer cannot fold. */
#ifdef ANTIREA_OPAQUE
#define ANTIREA_OPAQUE()                                                          \
  do {                                                                            \
    volatile unsigned long antirea_k =                                            \
        ((unsigned long)(ANTIREA_SEED) * 0x9E3779B1UL) ^ 0xA5A5UL;                \
    if (((antirea_k * 3UL) + 7UL) % 2UL == 0UL) {                                 \
      antirea_k ^= 0UL;                                                           \
    }                                                                             \
  } while (0)
#else
#define ANTIREA_OPAQUE() ((void)0)
#endif

/* Control-flow flattening wrapper for a statement block. */
#ifdef ANTIREA_CFF
#define ANTIREA_FLATTEN(body)                                                     \
  do {                                                                            \
    volatile int antirea_st = 0;                                                  \
    for (;;) {                                                                    \
      switch (antirea_st) {                                                       \
        case 0:                                                                   \
          body;                                                                   \
          antirea_st = 1;                                                         \
          break;                                                                  \
        default:                                                                  \
          antirea_st = 1;                                                         \
          break;                                                                  \
      }                                                                           \
      if (antirea_st == 1) break;                                                 \
    }                                                                             \
  } while (0)
#else
#define ANTIREA_FLATTEN(body)                                                      \
  do {                                                                             \
    body;                                                                          \
  } while (0)
#endif

#endif /* ANTIREA_H */
