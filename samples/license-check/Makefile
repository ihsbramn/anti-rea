CC ?= cc
OUT ?= ./sample
OPT ?= -O2
EXTRA_CFLAGS ?=

CFLAGS := -std=c11 -Wall -Wextra $(OPT) $(EXTRA_CFLAGS)

.PHONY: all clean
all: $(OUT)

$(OUT): src/main.c
	@mkdir -p $(dir $(OUT))
	$(CC) $(CFLAGS) -o $(OUT) src/main.c

clean:
	rm -f $(OUT)
