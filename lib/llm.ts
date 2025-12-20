const APP_ID = process.env.APP_ID; // same as in the URL
const WORDWARE_API_KEY = process.env.WORDWARE_API_KEY;

if (!APP_ID) {
    throw new Error('APP_ID environment variable is not set');
}

if (!WORDWARE_API_KEY) {
    throw new Error('WORDWARE_API_KEY environment variable is not set');
}

const ENDPOINT = `https://app.wordware.ai/api/released-app/${APP_ID}/run`;

const DECODER = new TextDecoder();

/** Runs the Wordware app and returns { reply, preset, melody } */
export async function getMelody(prompt: string) {
    const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${WORDWARE_API_KEY}`,
        },
        body: JSON.stringify({
            inputs: { "Music Type instructions": prompt },
            version: "^1.5",
        }),
    });

    if (!res.ok) {
        throw new Error(`Wordware error ${res.status}: ${await res.text()}`);
    }

    // ---- stream-aware parser ----
    const reader = res.body!.getReader();
    let buf = "";
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let final: any = null;

    while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buf += DECODER.decode(value, { stream: true });

        // Split on newline – each line is an individual JSON envelope
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);

            if (!line) continue;          // heartbeat / keep-alive
            
            try {
                const parsed = JSON.parse(line);
                const envelope = parsed?.value;

                if (!envelope || typeof envelope !== 'object') {
                    continue;
                }

                // The payload we care about arrives in the *last* "outputs" envelope
                if (envelope.type === "outputs" && envelope.values && typeof envelope.values === 'object') {
                    // Prefer the label you set in the Structured Generation node,
                    // else just grab the first entry.
                    const firstKey = Object.keys(envelope.values)[0];
                    if (firstKey) {
                        final = envelope.values[firstKey];
                    }
                }
            } catch (parseError) {
                // Skip malformed JSON lines (could be partial data or keep-alive)
                console.warn('Failed to parse JSON line:', parseError);
                continue;
            }
        }
    }

    if (!final) throw new Error("No outputs found in stream");

    console.log("Final output:", final);

    // Validate final object structure
    if (!final || typeof final !== 'object') {
        throw new Error("Invalid output format: expected an object");
    }

    if (typeof final.Reply !== 'string') {
        throw new Error("Invalid output format: Reply is missing or not a string");
    }

    if (typeof final.Preset !== 'string') {
        throw new Error("Invalid output format: Preset is missing or not a string");
    }

    if (!Array.isArray(final.Melody)) {
        throw new Error("Invalid output format: Melody is missing or not an array");
    }

    // Normalise to the shape your Tone.js code expects
    return {
        reply: final.Reply,
        preset: final.Preset,
        melody: final.Melody.map(
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (n: any) => {
                if (!n || typeof n !== 'object') {
                    throw new Error("Invalid melody note format");
                }
                return [
                    Number(n.ID) || 0,
                    n.NoteIdentifier || '',
                    Number(n.StartTime) || 0,
                    Number(n.Duration) || 0
                ];
            }
        ),
    };
}

