package app.mykeep.chatgpt;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/** A single, bounded OAuth transaction. No network-interface or OS changes. */
public final class LoopbackCallback implements AutoCloseable {
  // A blocked external-app navigation must leave an actionable page visible.
  private static final String RETURN_SCRIPT =
    "history.replaceState(null,'','/auth/callback');window.location.replace(document.getElementById('return').href);";
  private static final String RETURN_SCRIPT_POLICY =
    "script-src 'sha256-QaMqJbk03J8ATw8tGwHLPBUn2lP1OaPg2j7mxeCAuzw='";
  private final ServerSocket listener;
  private final String state;
  private final String returnUri;
  private final long deadline;
  private volatile String callback;

  public LoopbackCallback(String state, String returnUri, int timeoutMs) throws Exception {
    if (!state.matches("[A-Za-z0-9_-]{32,128}") || !returnUri.matches("mykeep(?:-dev)?://local/settings"))
      throw new IllegalArgumentException("Invalid callback configuration");
    this.state = state;
    this.returnUri = returnUri;
    this.deadline = System.currentTimeMillis() + Math.min(timeoutMs, 600_000);
    listener = new ServerSocket(0, 8, InetAddress.getByName("127.0.0.1"));
    listener.setSoTimeout(Math.min(timeoutMs, 600_000));
    Thread worker = new Thread(this::listen, "mykeep-oauth-loopback");
    worker.setDaemon(true);
    worker.start();
  }
  public String redirectUri() { return "http://127.0.0.1:" + listener.getLocalPort() + "/auth/callback"; }
  public String result() { return callback; }
  public String status() { return callback != null ? "received" : listener.isClosed() ? "closed" : "waiting"; }
  public boolean isClosed() { return listener.isClosed(); }
  @Override public void close() { try { listener.close(); } catch (Exception ignored) {} }

  private void listen() {
    try {
      while (!listener.isClosed() && System.currentTimeMillis() < deadline) {
        listener.setSoTimeout((int) Math.max(1, deadline - System.currentTimeMillis()));
        try (Socket connection = listener.accept()) {
          connection.setSoTimeout(1500);
          String header = header(connection.getInputStream());
          String[] lines = header.split("\r\n");
          String[] request = lines[0].split(" ");
          boolean valid = request.length == 3 && request[0].equals("GET") && request[2].equals("HTTP/1.1");
          Map<String, String> headers = new HashMap<>();
          for (int i = 1; i < lines.length; i++) {
            int separator = lines[i].indexOf(':');
            if (separator <= 0) { valid = false; continue; }
            String key = lines[i].substring(0, separator).toLowerCase(java.util.Locale.ROOT);
            if (headers.put(key, lines[i].substring(separator + 1).trim()) != null) valid = false;
          }
          valid &= ("127.0.0.1:" + listener.getLocalPort()).equals(headers.get("host"));
          URI uri = valid ? URI.create(request[1]) : URI.create("/invalid");
          valid &= !uri.isAbsolute() && uri.getRawAuthority() == null && uri.getRawPath().equals("/auth/callback") && uri.getRawFragment() == null;
          Map<String, String> params = new HashMap<>();
          if (uri.getRawQuery() != null) for (String part : uri.getRawQuery().split("&")) {
            String[] pair = part.split("=", 2);
            String key = URLDecoder.decode(pair[0], "UTF-8");
            String value = URLDecoder.decode(pair.length > 1 ? pair[1] : "", "UTF-8");
            if (params.put(key, value) != null) valid = false;
          }
          valid &= state.equals(params.get("state")) && (params.containsKey("code") || params.containsKey("error"));
          String response;
          if (valid) {
            callback = redirectUri() + "?" + uri.getRawQuery();
            // Only a fixed app link crosses into Android; no OAuth data in it.
            String html = "<!doctype html><html lang='ko'><meta charset='utf-8'>"
              + "<meta name='viewport' content='width=device-width, initial-scale=1'>"
              + "<title>mykeep으로 돌아가기</title>"
              + "<style>:root{color-scheme:light dark}body{font:17px/1.7 system-ui,sans-serif;margin:0;padding:32px 24px}"
              + "main{max-width:32rem;margin:32px auto}h1{font-size:26px;line-height:1.4}"
              + "a{display:block;padding:16px;margin:24px 0;border:1px solid;border-radius:12px;text-align:center;color:inherit}"
              + "p{overflow-wrap:anywhere}</style>"
              + "<main><h1>mykeep 연결 계속하기</h1>"
              + "<p>ChatGPT의 연결 응답을 받았습니다. 앱으로 돌아가 연결을 마무리해 주세요.</p>"
              + "<a id='return' href='" + returnUri + "'>mykeep으로 돌아가기</a>"
              + "<p>열리지 않으면 최근 앱 목록에서 mykeep을 다시 선택해 주세요.</p></main>"
              + "<script>" + RETURN_SCRIPT + "</script></html>";
            byte[] body = html.getBytes(StandardCharsets.UTF_8);
            response = "HTTP/1.1 200 OK\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nX-Content-Type-Options: nosniff\r\nContent-Security-Policy: default-src 'none'; "
              + RETURN_SCRIPT_POLICY + "; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: " + body.length + "\r\nConnection: close\r\n\r\n" + html;
          } else response = "HTTP/1.1 400 Bad Request\r\nCache-Control: no-store\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
          connection.getOutputStream().write(response.getBytes(StandardCharsets.UTF_8));
          connection.getOutputStream().flush();
          if (valid) break;
        } catch (java.net.SocketTimeoutException ignored) { /* Expiry is checked on every iteration. */ }
          catch (IllegalArgumentException ignored) { /* Malformed request must not complete the transaction. */ }
          catch (java.io.IOException ignored) { /* A local client may disconnect before replying. */ }
      }
    } catch (java.io.IOException ignored) { /* Cancel may close the listener during setSoTimeout. */ }
      finally { close(); }
  }
  private static String header(InputStream input) throws java.io.IOException {
    ByteArrayOutputStream buffer = new ByteArrayOutputStream();
    int suffix = 0;
    while (buffer.size() < 16_384) {
      int b = input.read();
      if (b < 0) throw new java.io.IOException("Incomplete request");
      buffer.write(b);
      suffix = (suffix << 8) | b;
      if (suffix == 0x0d0a0d0a) return buffer.toString("US-ASCII").substring(0, buffer.size() - 4);
    }
    throw new java.io.IOException("Oversized request");
  }
}
