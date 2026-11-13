package app.mykeep.chatgpt;

import java.net.Socket;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.KeyPairGenerator;
import java.security.Signature;
import java.security.MessageDigest;
import java.security.interfaces.RSAPublicKey;
import java.util.Base64;

/** Host-JVM tests execute the exact Android protocol/security helpers. No device needed. */
public final class ProtocolTest {
  private static void check(boolean condition) { if (!condition) throw new AssertionError(); }
  private static String request(LoopbackCallback server, String target, String host) throws Exception {
    try (Socket socket = new Socket("127.0.0.1", new URI(server.redirectUri()).getPort())) {
      socket.setSoTimeout(3000);
      socket.getOutputStream().write(("GET " + target + " HTTP/1.1\r\nHost: " + host + "\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
      return new String(socket.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
    }
  }
  public static void main(String[] args) throws Exception {
    String state = "a".repeat(64);
    try (LoopbackCallback callback = new LoopbackCallback(state, "mykeep://local/settings", 3000)) {
      String host = new URI(callback.redirectUri()).getAuthority();
      check(callback.redirectUri().startsWith("http://127.0.0.1:"));
      check(callback.status().equals("waiting"));
      check(request(callback, "/auth/callback?code=secret-code&state=bad", host).startsWith("HTTP/1.1 400"));
      check(request(callback, "/callback?code=secret-code&state=" + state, host).startsWith("HTTP/1.1 400"));
      check(request(callback, "/auth/callback?code=secret-code&state=" + state, "evil.example").startsWith("HTTP/1.1 400"));
      check(request(callback, "/auth/callback?code=x&code=y&state=" + state, host).startsWith("HTTP/1.1 400"));
      check(callback.result() == null);
      check(callback.status().equals("waiting"));
      String response = request(callback, "/auth/callback?code=secret-code&client_id=oaiapp_test&state=" + state, host);
      check(response.startsWith("HTTP/1.1 200"));
      check(!response.contains("\r\nLocation:"));
      check(response.contains("href='mykeep://local/settings'"));
      check(response.contains("mykeep으로 돌아가기"));
      check(response.contains("최근 앱 목록"));
      check(!response.contains("secret-code"));
      check(!response.contains("oaiapp_test"));
      check(response.contains("Cache-Control: no-store"));
      check(response.contains("Referrer-Policy: no-referrer"));
      check(response.contains("X-Content-Type-Options: nosniff"));
      String body = response.substring(response.indexOf("\r\n\r\n") + 4);
      String script = body.substring(body.indexOf("<script>") + 8, body.indexOf("</script>"));
      String hash = Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-256").digest(script.getBytes(StandardCharsets.UTF_8)));
      check(response.contains("script-src 'sha256-" + hash + "'"));
      check(script.startsWith("history.replaceState(null,'','/auth/callback');"));
      check(response.contains("Content-Length: " + body.getBytes(StandardCharsets.UTF_8).length + "\r\n"));
      check(callback.result().contains("code=secret-code"));
      check(callback.status().equals("received"));
      check(!callback.status().contains("secret-code"));
      for (int i = 0; i < 100 && !callback.isClosed(); i++) Thread.sleep(5);
      check(callback.isClosed());
      check(callback.status().equals("received"));
    }
    try (LoopbackCallback callback = new LoopbackCallback(state, "mykeep-dev://local/settings", 3000)) {
      String response = request(callback, "/auth/callback?error=access_denied&state=" + state, new URI(callback.redirectUri()).getAuthority());
      check(response.startsWith("HTTP/1.1 200"));
      check(response.contains("href='mykeep-dev://local/settings'"));
      check(!response.contains("access_denied"));
      check(callback.result().contains("error=access_denied"));
    }
    LoopbackCallback cancelled = new LoopbackCallback(state, "mykeep://local/settings", 3000);
    cancelled.close(); check(cancelled.isClosed()); check(cancelled.result() == null); check(cancelled.status().equals("closed"));
    LoopbackCallback expired = new LoopbackCallback(state, "mykeep://local/settings", 20);
    for (int i = 0; i < 100 && !expired.isClosed(); i++) Thread.sleep(5);
    check(expired.isClosed());
    check(expired.status().equals("closed"));
    try { new LoopbackCallback(state, "https://evil.example", 3000); throw new AssertionError(); }
    catch (IllegalArgumentException expected) { }

    KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA"); generator.initialize(2048);
    var pair = generator.generateKeyPair(); var key = (RSAPublicKey) pair.getPublic();
    var encoder = Base64.getUrlEncoder().withoutPadding();
    String n = encoder.encodeToString(key.getModulus().toByteArray()), e = encoder.encodeToString(key.getPublicExponent().toByteArray());
    Signature signer = Signature.getInstance("SHA256withRSA"); signer.initSign(pair.getPrivate());
    signer.update("header.payload".getBytes(StandardCharsets.US_ASCII)); String signature = encoder.encodeToString(signer.sign());
    check(RsaSignature.verify("header.payload", signature, n, e));
    check(!RsaSignature.verify("header.changed", signature, n, e));
    check(!RsaSignature.verify("header.payload", "broken", n, e));
    check(!RsaSignature.verify("header.payload", signature, "bad", e));
    System.out.println("Native protocol helpers passed: loopback binding, state, path, host, duplicate query, one-shot, cancel, expiry, rendered return page, CSP script integrity, secret-free return, RSA valid/tampered/malformed.");
  }
}
