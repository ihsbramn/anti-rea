#include <stdio.h>

#include "antirea.h"

__attribute__((used)) static const char kAnchor[] = "ANTIREA_ANCHOR_string_table_lookup";

int main(void) {
  (void)kAnchor;
  ANTIREA_JUNK();
  ANTIREA_OPAQUE();

  const char *alpha = ANTIREA_STR("alpha-secret");
  const char *beta = ANTIREA_STR("beta-secret");
  const char *gamma = ANTIREA_STR("gamma-secret");

  printf("%s\n", alpha[0] == 'a' ? alpha : beta);
  return (beta[0] != '\0' && gamma[0] != '\0') ? 0 : 1;
}
