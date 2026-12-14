# Browser smoke test: facilitator builds an activity, runs a session, a phone participant answers, results and CSV export.
import sys, re, time
from playwright.sync_api import sync_playwright, expect

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8787"
SH = "/tmp/shots"
errors = []

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    host_ctx = b.new_context(viewport={"width": 1366, "height": 800}, accept_downloads=True)
    host = host_ctx.new_page()
    host.on("console", lambda m: errors.append(("host", m.text)) if m.type == "error" else None)
    host.on("pageerror", lambda e: errors.append(("host", str(e))))

    host.goto(BASE + "/masuk")
    host.get_by_label("Email").fill("admin@test.id"); host.get_by_label("Kata sandi").fill("rahasia123")
    host.get_by_role("button", name="Masuk").click()
    expect(host.get_by_text("Ringkasan seluruh aktivitas")).to_be_visible()
    host.screenshot(path=f"{SH}/1_dashboard.png")

    host.goto(BASE + "/app/aktivitas?baru=1")
    host.get_by_label("Judul").fill("Pelatihan UI uji")
    host.get_by_role("button", name="Buat dan lanjut").click()
    expect(host.get_by_role("heading", name="Pelatihan UI uji")).to_be_visible()

    # add questions
    def add(type_label):
        host.get_by_role("button", name="Tambah pertanyaan").click()
        host.get_by_role("button", name=re.compile("^" + type_label)).first.click()
    add("Pilihan ganda")
    host.get_by_placeholder("Tulis pertanyaan").first.fill("Berapa hasil 2 + 2?")
    host.get_by_placeholder("Pilihan 1").fill("3"); host.get_by_placeholder("Pilihan 2").fill("4")
    host.get_by_label("Jawaban benar: 4").check()
    add("Skala Likert")
    host.get_by_placeholder("Tulis pertanyaan").nth(1).fill("Saya puas dengan pelatihan")
    add("Awan kata")
    host.get_by_placeholder("Tulis pertanyaan").nth(2).fill("Satu kata tentang hari ini")
    host.get_by_role("button", name="Simpan pertanyaan").click()
    expect(host.get_by_text("Tersimpan")).to_be_visible()
    host.screenshot(path=f"{SH}/2_builder.png", full_page=True)

    host.get_by_role("tab", name="Sesi").click()
    host.get_by_role("button", name="Mulai sesi baru").click()
    host.wait_for_url(re.compile(r"/app/sesi/"))
    code_el = host.locator("[aria-label^='Kode sesi']")
    expect(code_el).to_be_visible()
    code = code_el.get_attribute("aria-label").split()[-1]
    print("kode sesi:", code)
    host.screenshot(path=f"{SH}/3_lobby.png")

    # participant on a phone
    ph_ctx = b.new_context(viewport={"width": 390, "height": 800}, device_scale_factor=2, is_mobile=True, has_touch=True)
    ph = ph_ctx.new_page()
    ph.on("pageerror", lambda e: errors.append(("phone", str(e))))
    ph.goto(BASE + "/gabung")
    ph.get_by_label("Kode sesi").fill(code); ph.get_by_role("button", name="Lanjut").click()
    ph.get_by_label("Nama panggilan").fill("Sari"); ph.get_by_role("button", name="Bergabung").click()
    expect(ph.get_by_text("Anda sudah masuk")).to_be_visible()
    ph.screenshot(path=f"{SH}/4_phone_wait.png")
    expect(host.get_by_text("peserta sudah bergabung")).to_contain_text("1")

    host.get_by_role("button", name="Mulai sesi").click()
    host.get_by_role("button", name="Buka jawaban").click()
    expect(ph.get_by_text("Berapa hasil 2 + 2?")).to_be_visible()
    ph.screenshot(path=f"{SH}/5_phone_question.png")
    ph.get_by_role("radio", name=re.compile("4")).click()
    ph.get_by_role("button", name="Kirim jawaban").click()
    expect(ph.get_by_text("Jawaban terkirim")).to_be_visible()
    expect(host.get_by_text("1 dari 1 peserta menjawab")).to_be_visible(timeout=5000) if False else None
    expect(host.locator("p[role=status]").filter(has_text="peserta menjawab")).to_contain_text("1")
    host.screenshot(path=f"{SH}/6_host_live.png")
    host.get_by_role("button", name="Tutup jawaban").click()
    expect(ph.get_by_text("Benar", exact=True)).to_be_visible()
    ph.screenshot(path=f"{SH}/7_phone_feedback.png")

    # next questions: likert + wordcloud
    host.get_by_role("button", name="Berikutnya").click(); host.get_by_role("button", name="Buka jawaban").click()
    ph.get_by_role("radio", name="Setuju", exact=True).click(); ph.get_by_role("button", name="Kirim jawaban").click()
    expect(ph.get_by_text("Jawaban terkirim")).to_be_visible()
    host.get_by_role("button", name="Berikutnya").click(); host.get_by_role("button", name="Buka jawaban").click()
    ph.get_by_label("Jawaban").fill("seru"); ph.get_by_role("button", name="Kirim jawaban").click()
    expect(ph.get_by_text("Jawaban terkirim")).to_be_visible()
    host.screenshot(path=f"{SH}/8_host_wordcloud.png")

    host.once("dialog", lambda d: d.accept())
    host.get_by_role("button", name="Akhiri sesi").click()
    expect(host.get_by_role("heading", name="Sesi selesai")).to_be_visible()
    expect(ph.get_by_text("Terima kasih!")).to_be_visible()
    ph.screenshot(path=f"{SH}/9_phone_end.png")

    time.sleep(1)
    host.get_by_role("link", name="Lihat hasil dan ekspor").click()
    expect(host.get_by_text("Tingkat partisipasi")).to_be_visible(timeout=8000)
    host.screenshot(path=f"{SH}/10_results.png", full_page=True)
    host.get_by_role("tab", name="Per pertanyaan").click()
    host.screenshot(path=f"{SH}/11_results_q.png", full_page=True)
    host.get_by_role("tab", name="Ekspor data").click()
    with host.expect_download() as dl:
        host.get_by_role("button", name="Unduh CSV").first.click()
    path = dl.value.path(); text = open(path, encoding="utf-8-sig").read()
    print(text.splitlines()[0]); print("baris:", len(text.strip().splitlines()) - 1)
    assert "response_id" in text and "seru" in text
    b.close()

print("KESALAHAN KONSOL:", errors if errors else "tidak ada")
