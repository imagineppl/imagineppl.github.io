# Images for the social demo

The demo shows only scenes whose image exists in `demo/img/`. Today only `cafe.jpg` exists.
To add a scene: open the Gemini app (Nano Banana, free), attach `demo/img/koral-source.jpg` (or `koral-identity.jpg` once it exists) as the reference,
paste the prompt, download the result and save it under the file name below. No code change is needed.

Start every prompt with:
> Use the attached photo as the identity reference. Create a photorealistic, candid photo of exactly this woman: same face, curly dark hair, skin tone and age. Vertical 4:5, natural light, shot on a 50mm lens, no text, no watermark.

| File | Prompt (add after the line above) |
|---|---|
| `carmel.jpg` | Morning coffee at the Carmel Market in Tel Aviv, colorful fruit stalls behind her, black leather jacket. |
| `beach.jpg` | Running along the Tel Aviv beach promenade at sunset, sportswear, golden light, sea on the left. |
| `rooftop.jpg` | Birthday dinner with friends on a Tel Aviv rooftop at night, elegant evening wear, string lights, cake with candles. |
| `grad.jpg` | Just finished her last university exam, jumping with joy outside a campus building, casual sweatshirt. |
| `cowork.jpg` | Working on a laptop in a bright coworking space, casual sweatshirt, focused and smiling. |
| `jaffa.jpg` | Walking through the old stone alleys of Jaffa in the afternoon, black leather jacket. |
| `thailand.jpg` | Standing on a white sand beach in Thailand with long-tail boats behind her, casual summer clothes. |

## New scenes

| File | Prompt | Reference images |
|---|---|---|
| `japan.jpg` | Eating ramen at a small wooden ramen bar in Tokyo at night, wearing a traditional kimono, steam rising from the bowl, warm lantern light, chopsticks in hand, smiling. | Identity photo |
| `gadi.jpg` | Image 1 is her, image 2 is her friend. Both of them sit at a café table in Tel Aviv with coffee, talking business and laughing, both fully dressed in smart casual clothes. Keep both faces identical to the references. | Her photo + a face photo of the friend |

Tip: give the model a clear, well-lit face photo of each person. A face crop is enough, and the model invents the clothes.

## Profile identity

`koral-identity.jpg`: attach `koral-source.jpg` and ask for "a clean identity reference portrait of the same woman: head and upper torso, facing the camera, natural smile, simple neutral top, softly blurred bright interior, photorealistic, square". When the file exists, the profile switches to "Identity locked".
