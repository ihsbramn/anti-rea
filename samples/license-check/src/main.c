#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* Role anchor: locate the key-check function in analyzer output. */
__attribute__((used)) static const char kAnchor[] =
    "ANTIREA_ANCHOR_license_check_key";

__attribute__((noinline)) static int verify_key(const char *key) {
  (void)kAnchor;

  if (key == NULL) {
    printf("license invalid\n");
    return 1;
  }

  unsigned long parsed = strtoul(key, NULL, 16);
  if (parsed == 0x1F3AUL) {
    printf("license ok\n");
    return 0;
  }

  printf("license invalid\n");
  return 1;
}

int main(int argc, char **argv) {
  const char *key = NULL;
  for (int i = 1; i < argc; i++) {
    if (strcmp(argv[i], "--key") == 0 && i + 1 < argc) {
      key = argv[++i];
    }
  }
  return verify_key(key);
}
