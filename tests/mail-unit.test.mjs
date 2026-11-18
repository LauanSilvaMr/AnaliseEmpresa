import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import net from "node:net";
test("mail is queued privately and only explicit delivery contacts loopback SMTP", async () => {
  const { createMailService } = await import("../server/mail.mjs");
  const dir = await mkdtemp(tmpdir() + "/adtis-mail-");
  let content = "";
  const server = net.createServer((s) => {
    s.write("220 synthetic\r\n");
    let data = false;
    s.on("data", (b) => {
      const value = b.toString();
      content += value;
      if (data) {
        if (value.includes("\r\n.\r\n")) {
          data = false;
          s.write("250 accepted\r\n");
        }
      } else if (value.startsWith("DATA")) {
        data = true;
        s.write("354 go\r\n");
      } else if (value.startsWith("QUIT")) s.end("221 bye\r\n");
      else s.write("250 ok\r\n");
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    const mail = createMailService({
      directory: dir,
      smtp: { host: "127.0.0.1", port: server.address().port },
    });
    const message = await mail.queue({
      to: "synthetic@example.test",
      subject: "Convite",
      text: "token synthetic",
    });
    assert.equal(content, "");
    assert.equal((await mail.list()).length, 1);
    await mail.deliver(message.id);
    assert.match(content, /token synthetic/);
    assert.equal((await mail.list())[0].delivered, true);
    await assert.rejects(() =>
      mail.queue({ to: "a\r\nBcc:x@example.test", subject: "bad", text: "x" }),
    );
  } finally {
    await new Promise((r) => server.close(r));
    await rm(dir, { recursive: true, force: true });
  }
});
