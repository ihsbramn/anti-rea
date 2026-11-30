#include <stdio.h>

#include "antirea.h"

__attribute__((used)) static const char kAnchor[] = "ANTIREA_ANCHOR_state_machine_final";

__attribute__((noinline)) static int step(int state) {
  (void)kAnchor;

  switch (state) {
    case 0:
      return 1;
    case 1:
      return 2;
    case 2:
      return 3;
    default:
      return 3;
  }
}

int main(void) {
  int state = 0;
  for (int i = 0; i < 8 && state != 3; i++) {
    state = step(state);
  }
  printf(ANTIREA_STR("state: done\n"));
  return state == 3 ? 0 : 1;
}
