#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

#ifdef __APPLE__
#include <sys/proc.h>
#include <sys/sysctl.h>
#include <sys/types.h>
#endif

#include "antirea.h"

__attribute__((used)) static const char kAnchor[] = "ANTIREA_ANCHOR_integrity_guard";

static const unsigned char kBlob[] = {0x12, 0x34, 0x56, 0x78};

static unsigned long checksum(void) {
  unsigned long sum = 0;
  for (unsigned long i = 0; i < sizeof(kBlob); i++) {
    sum ^= kBlob[i];
  }
  return sum;
}

static int traced(void) {
#ifdef ANTIREA_ANTIDEBUG
  const char *forced = getenv("ANTIREA_FAKE_TRACER");
  if (forced != NULL && forced[0] == '1') {
    return 1;
  }
#if defined(__APPLE__)
  int mib[4] = {CTL_KERN, KERN_PROC, KERN_PROC_PID, getpid()};
  struct kinfo_proc info;
  size_t length = sizeof(info);
  if (sysctl(mib, 4, &info, &length, NULL, 0) == 0) {
    return (info.kp_proc.p_flag & P_TRACED) != 0;
  }
#elif defined(__linux__)
  FILE *status = fopen("/proc/self/status", "r");
  if (status != NULL) {
    char line[256];
    while (fgets(line, sizeof(line), status) != NULL) {
      if (strncmp(line, "TracerPid:", 10) == 0) {
        int pid = atoi(line + 10);
        fclose(status);
        return pid != 0;
      }
    }
    fclose(status);
  }
#endif
#endif /* ANTIREA_ANTIDEBUG */
  return 0;
}

int main(void) {
  (void)kAnchor;
  ANTIREA_JUNK();
  ANTIREA_OPAQUE();

  if (checksum() != 0x08UL) {
    printf(ANTIREA_STR("tampered\n"));
    return 1;
  }
#ifdef ANTIREA_INTEGRITY
  volatile unsigned char guard = kBlob[0];
  if (guard != 0x12) {
    printf(ANTIREA_STR("tampered\n"));
    return 1;
  }
#endif
  if (traced()) {
    printf(ANTIREA_STR("tracer detected\n"));
    return 2;
  }

  printf(ANTIREA_STR("integrity ok\n"));
  return 0;
}
