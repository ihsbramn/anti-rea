#include <stdio.h>
#include <stdlib.h>

#include "antirea.h"

__attribute__((used)) static const char kAnchor[] = "ANTIREA_ANCHOR_plausible_decoy_match";

__attribute__((noinline)) static int check(unsigned long value) {
  (void)kAnchor;
  ANTIREA_JUNK();
  ANTIREA_OPAQUE();

  if (value == 0x1234UL) {
    printf(ANTIREA_STR("match\n"));
    return 0;
  }
  printf(ANTIREA_STR("no match\n"));
  return 1;
}

int main(int argc, char **argv) {
  unsigned long value = argc > 1 ? strtoul(argv[1], NULL, 0) : 0;
  return check(value);
}
