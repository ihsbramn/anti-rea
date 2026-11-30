#include <stdio.h>

#include "antirea.h"

__attribute__((used)) static const char kAnchor[] = "ANTIREA_ANCHOR_state_machine_final";

__attribute__((noinline)) static int step(int state) {
  (void)kAnchor;
  ANTIREA_JUNK();
  ANTIREA_OPAQUE();

  int next = 3;
  ANTIREA_FLATTEN(
    switch (state) {
      case 0:
        next = 1;
        break;
      case 1:
        next = 2;
        break;
      case 2:
        next = 3;
        break;
      default:
        next = 3;
        break;
    }
  );
  return next;
}

int main(void) {
  int state = 0;
  for (int i = 0; i < 8 && state != 3; i++) {
    state = step(state);
  }
  printf(ANTIREA_STR("state: done\n"));
  return state == 3 ? 0 : 1;
}
