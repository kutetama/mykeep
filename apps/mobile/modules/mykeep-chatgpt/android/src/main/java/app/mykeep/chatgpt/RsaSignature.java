package app.mykeep.chatgpt;

import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.Signature;
import java.security.spec.RSAPublicKeySpec;
import java.io.ByteArrayOutputStream;

public final class RsaSignature {
  private RsaSignature() {}

  public static boolean verify(String input, String encodedSignature, String n, String e) {
    try {
      if (input.length() > 100_000 || encodedSignature.length() > 2048 || n.length() > 2048 || e.length() > 16) return false;
      BigInteger modulus = new BigInteger(1, decode(n));
      BigInteger exponent = new BigInteger(1, decode(e));
      if (modulus.bitLength() < 2048 || modulus.bitLength() > 8192 || exponent.signum() <= 0) return false;
      Signature verifier = Signature.getInstance("SHA256withRSA");
      verifier.initVerify(KeyFactory.getInstance("RSA").generatePublic(new RSAPublicKeySpec(modulus, exponent)));
      verifier.update(input.getBytes(StandardCharsets.US_ASCII));
      return verifier.verify(decode(encodedSignature));
    } catch (Exception ignored) { return false; }
  }

  // java.util.Base64 needs Android API 26; this module also supports API 24/25.
  private static byte[] decode(String value) {
    if (!value.matches("[A-Za-z0-9_-]+={0,2}")) throw new IllegalArgumentException();
    String raw = value.replaceAll("=+$", "");
    if (raw.length() % 4 == 1) throw new IllegalArgumentException();
    String alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    ByteArrayOutputStream bytes = new ByteArrayOutputStream();
    int buffer = 0, bits = 0;
    for (int i = 0; i < raw.length(); i++) {
      buffer = (buffer << 6) | alphabet.indexOf(raw.charAt(i));
      bits += 6;
      if (bits >= 8) { bits -= 8; bytes.write((buffer >> bits) & 255); }
    }
    if ((buffer & ((1 << bits) - 1)) != 0) throw new IllegalArgumentException();
    return bytes.toByteArray();
  }
}
