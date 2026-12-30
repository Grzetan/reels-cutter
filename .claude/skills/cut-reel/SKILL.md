---
name: cut-reel
description: Cięcie surowego nagrania w rolkę na IG/TikTok z napisami. Użyj, gdy użytkownik prosi, żeby zmontować lub pociąć filmik bazowy (np. „zmontuj mi rolkę <nazwa>”, „potnij mi ten filmik”). Wynik trafia do out/<nazwa>.mp4.
---

# Montaż rolki (instrukcja dla agenta)

Gdy użytkownik prosi o zmontowanie rolki (np. „zmontuj mi rolkę `<nazwa>`”), wykonaj po kolei poniższe kroki w głównym katalogu repo.

## Krok 1: Znajdź plik wejściowy
Szukaj pliku `<nazwa>.mp4` w `input/` (albo użyj ścieżki podanej przez użytkownika).

## Krok 2: Transkrypcja przez Soniox
Uruchom:

```bash
node scripts/transcribe.mjs input/<nazwa>.mp4
```

Skrypt wczyta `SONIOX_API_KEY` z `.env` i zapisze:
- `work/<nazwa>/transcript.txt` — ponumerowana transkrypcja (`[id] słowo`) z zaznaczonymi pauzami `[PAUSE Xs]`
- `work/<nazwa>/transcript.json` — dokładne timestampy słów

## Krok 3: Wybierz ostatnie take'i (to robisz Ty jako agent)
Przeczytaj dokładnie `work/<nazwa>/transcript.txt`.

Użytkownik nagrywa rolki tak, że powtarza zdania/fragmenty po kilka razy, aż wyjdą czysto — **zawsze zostawiaj wyłącznie OSTATNI (finalny) udany take** każdej powtórzonej myśli/zdania, **w całości**:
- Wyrzucaj nieudane początki, zająknięcia, przerwane zdania i wcześniejsze próby powiedzenia tego samego.
- Jeden take to ciągły fragment od pierwszego do ostatniego słowa tej próby. Krótka pauza w środku zdania zostaje — nie wycinaj jej i nie składaj zdania z kilku prób (początek z jednej, dokończenie z kolejnej).
- Zostawiaj tylko ostatnią, najlepszą wersję każdego fragmentu w kolejności chronologicznej.
- Powtórka to też ta sama myśl powiedziana innymi słowami (np. „I jak mamy dobre podstawy w jednym, to łatwo się dogadać w drugim…”, a zaraz potem „Bo jeśli mamy dobrą znajomość jednego frameworka, to łatwo nam się dogadać z agentem…”). Zostaw tylko ostatnią wersję, nawet jeśli obie są w jednym ciągłym nagraniu — dziel take na granicy zdań.
- Zająknięcia na początku zdania („Tak samo, tak samo jest…”, „Bo większość, bo większość…”) wycinaj, zaczynając take od ostatniego powtórzenia.
- Jeśli zdanie z wcześniejszej próby padło tylko raz, a kolejne próby powtarzają już tylko następne zdanie, to wcześniejsze zdanie zostaw jako osobny take (cięcie na granicy zdań, nigdy w środku zdania).
- To rolka na IG/TikTok — liczy się utrzymanie uwagi. Nie zostawiaj fragmentów, które tylko powtarzają wcześniej powiedzianą tezę.
- Nie nachodź zakresami na siebie.

Przed renderem popraw w `work/<nazwa>/transcript.json` (pole `text`) oczywiste błędy rozpoznania nazw własnych, bo z tego powstają napisy (np. „Grok” → „Groq”, gdy mowa o chipach LPU; „Cloud Code” → „Claude Code”). Jeśli wycięty początek zostawia słowo z małej litery na starcie zdania, zmień je na wielką literę.

Zapisz wybrane zakresy słów do `work/<nazwa>/takes.json`:

```json
{
  "takes": [
    { "start_word_id": 4, "end_word_id": 15, "reason": "ostatni take wstępu" },
    { "start_word_id": 22, "end_word_id": 38, "reason": "ostatni take punktu 1" }
  ]
}
```

## Krok 4: Cięcie wideo i wypalenie napisów
Uruchom:

```bash
node scripts/render.mjs input/<nazwa>.mp4
```

Skrypt automatycznie:
- zostawia każdy take w całości (razem z pauzami w środku zdania) i wycina tylko to, co jest poza take'ami,
- obcina ciszę po ostatnim słowie take'a (timestamp tego słowa często obejmuje pauzę aż do kolejnej próby),
- przeliczy timestampy słów na nowy timeline i zapisze `work/<nazwa>/cuts.json`,
- wygeneruje napisy ASS (`work/<nazwa>/captions.ass`): białe, czarny obrys 2 px, na środku w 4/5 od góry, grupy do 6 słów łamane na dwie linie, każde nowe słowo szybko się fade'uje (120 ms) zamiast wskakiwać od razu,
- wyrenderuje gotowe wideo do `out/<nazwa>.mp4`.

Opcjonalne flagi `scripts/render.mjs`:
- `--out out/<inna-nazwa>.mp4`
- `--max-words 6`
- `--takes <ścieżka-do-takes.json>`
