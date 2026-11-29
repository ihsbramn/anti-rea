#ifndef ANTIREA_H
#define ANTIREA_H

/*
 * Default, unprotected spelling. The string-encrypt transform rewrites
 * ANTIREA_STR("...") invocations in the working source copy into encrypted
 * byte arrays plus a runtime decode, so the plaintext never reaches the binary.
 * Role anchors are plain literals and are deliberately left untouched.
 */
#define ANTIREA_STR(s) (s)

#endif /* ANTIREA_H */
