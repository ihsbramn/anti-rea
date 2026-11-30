CC ?= cc
OUT ?= ./sample
OPT ?= -O2
EXTRA_CFLAGS ?=
ANTIREA_INCLUDE ?= ../../protections/include

CFLAGS := -std=c11 -Wall -Wextra -I$(ANTIREA_INCLUDE) $(OPT) $(EXTRA_CFLAGS)

.PHONY: all clean
all: $(OUT)

$(OUT): src/main.c
	@mkdir -p $(dir $(OUT))
	$(CC) $(CFLAGS) -o $(OUT) src/main.c

clean:
	rm -f $(OUT)
