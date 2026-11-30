#include <stdio.h>
#include <stdlib.h>

#include "antirea.h"

__attribute__((used)) static const char kAnchor[] = "ANTIREA_ANCHOR_hash_router_route";

static unsigned long mix(unsigned long value) { return (value ^ 0x5A5AUL) & 0xFFUL; }

__attribute__((noinline)) static int route(unsigned long value) {
  (void)kAnchor;
  ANTIREA_JUNK();
  ANTIREA_OPAQUE();

  unsigned long bucket = mix(value);
  if (bucket == 0x2BUL) {
    printf(ANTIREA_STR("route alpha\n"));
    return 0;
  }
  if (bucket == 0x2CUL) {
    printf(ANTIREA_STR("route beta\n"));
    return 0;
  }
  printf(ANTIREA_STR("route none\n"));
  return 1;
}

int main(int argc, char **argv) {
  unsigned long value = argc > 1 ? strtoul(argv[1], NULL, 0) : 0;
  return route(value);
}
