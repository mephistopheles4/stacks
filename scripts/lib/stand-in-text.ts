/**
 * Replaces a provider's prose with invented text of the same shape.
 *
 * Both capture scripts pass every fresh response through `standInProse` before
 * writing it, so no publisher's blurb reaches `fixtures/api/`. Each word becomes
 * another of about the same length in the same language. Tags, entities, line
 * breaks, punctuation and capitals stay where they were, because those are what
 * the parsers have to cope with. The result reads as nonsense, which is fine: no
 * test reads it for meaning.
 *
 * The same input always gives the same output, so a re-capture of an unchanged
 * answer leaves no diff.
 */

/** The response fields that hold prose. Everything else is a fact and is kept. */
export const PROSE_FIELDS: ReadonlySet<string> = new Set(['description', 'textSnippet']);

interface Language {
  /** Common short words that tell this language from the other three. */
  readonly markers: ReadonlySet<string>;
  readonly words: readonly string[];
}

function language(markers: string, words: string): Language {
  return { markers: new Set(markers.split(' ')), words: words.trim().split(/\s+/) };
}

const ENGLISH = language(
  'the and of to is with your for',
  `
  an at by he if in it my no of on or so to up us we
  and bee cup dew elm fog hen ink jar kit log mud oak owl pie rye sea tin urn wax
  barn bell boat clay corn crow dusk fern gate goat hill kiln lamp moss pond rope sail salt wool yarn
  amber attic brook candy cedar cider cloak daisy ferry flute grain heron honey ivory kayak ladle maple otter pearl quilt raven shore spoon thyme wagon wheat
  anchor barley basket button candle canyon cellar copper garden harbor kettle lantern magpie meadow millet mitten orchid pebble pepper saddle thread timber turnip velvet violet walnut willow window
  acrobat blanket blossom cabbage caravan chimney compass cottage cricket curtain feather gondola harvest juniper lantern lobster mustard orchard pottery pumpkin sparrow teacups thistle trellis village weather whistle
  barnacle birdsong blizzard chestnut cinnamon doorstep driftoak elephant farmyard fishnets hazelnut hedgehog lavender marigold moonbeam mountain mushroom overcoat porridge raincoat riverbed seashore shepherd sunlight treetops windmill
  beekeeper boathouse bookshelf buttercup butterfly clockwork cranberry crocodile dandelion driftwood goldsmith jellyfish limestone moonlight nightfall porcupine raspberry saltwater snowflake stonewall sunflower toadstool
  applecarts blackberry buttermilk candlewick chandelier gooseberry greenhouse lighthouse peppermint riverbanks rowanberry salamander sandcastle strawberry tablecloth toboggans waterwheel weathervane wheelhouse
  boysenberry clothesline cobblestone cornflowers gingerbread grasshopper marketplace needlepoint nightingale nutcrackers rockpoolers sandcastles silversmith smokehouses watercolour weathervane windowsills
  butterscotch candlesticks haberdashery hummingbirds lighthouses marshmallows paperweights sledgehammer thistledowns whippoorwill whitewashers
  chrysanthemum housewarmings lamplighters letterpresses pumpkinflower rollercoaster thunderclouds watercressing
  candlesnuffers rhododendrons strawberryfield weathercockery
  `,
);

const PORTUGUESE = language(
  'uma os para em não como dos mais',
  `
  ao as da de do em eu na no os ou se um
  avó céu chá com mar mel pão pés rio rua sal sol uma uva voz
  água alho azul baú bola café casa flor lago lebre lenha lobo maçã milho neve noz pato rosa sino vela
  areia barco cesto chuva farol festa folha limão milho navio órfão ovelha pedra pomar ponte praia queijo rápido vento
  abelha balcão canela cavalo colher feijão jardim jarros moinho padeiro pêssego sótão varanda violão xícara
  abóbora armário cebolas chaleira coração estábulo formiga galinha lanterna laranja manteiga montanha pássaro plátano ribeira toalhas
  almofada andorinha biscoito borboleta caminhos carroças castanha cozinhas espantalho fogueira gaivotas girassol joaninha lavanda mosquitos pescador telhados
  amendoeira cobertores jardineiro marmelada orvalhadas passarinho tartaruga trovoadas
  amendoeiras bibliotecas carpinteiro framboesas guardachuva lamparinas rouxinóis tempestade
  caranguejos carpinteiros confeitarias jardinagens relojoeiros sapateiros
  confeitaria encadernador marinheiros candeeirinhos passarinhadas desembarcadouro
  `,
);

const ITALIAN = language(
  'il di che per gli della è una sono',
  `
  al da di ed ha il in la le lo ma se su un
  blu con due era gli mai oro più qui tre una uva zio
  arco baco caffè cane casa città filo lago lana luna mare miele nave neve olio orto pane pino riso rosa sale sera tetto vino
  acqua barca bosco carta cesto conte erica fieno fiume gallo grano lepre libro mulino papà pesca pioggia ponte porto scala sedia tazza torre vento volpe
  albero aratro burro camino campana candela castagna cavallo cigno civetta farina gelato giardino limone nuvola panino perché tavolo zucche
  arancia bottega capanna cestino coperta farfalla finestra formica gallina lampada lanterna lumache mattina merenda ombrello pentola rondine trattore
  biscotti calzolaio caraffe contadino forchetta girasole lucertola marmellata montagna nocciola passeri pastella pescatore rosmarino sentiero violette
  arcobaleno campanile cioccolata coccinella fisarmonica libellula mandorlo panettiere pettirosso rosmarino scoiattolo tartaruga temporale vendemmia
  asciugamani falegnameria giardiniere melagranate orologiaio pasticcere pescivendolo primavere zafferano
  biancospino cartolibreria fisarmoniche girandoline pasticceria spazzacamino temperamatite
  annaffiatoio apparecchiatura mongolfiere portaombrelli attaccapanni
  `,
);

const ROMANIAN = language(
  'si sa de la pentru cu care din',
  `
  ac al am ca cu da de el ia la ne nu pe sa si un
  aur bou cal cas dar din foc lac lan lup mac mal nas nor oua pod rau sac sat unt vin vis
  apus baba brad casa ceai cort deal fier floare geam iepure lapte masa miere morar nuca olar paine plop ploaie rata roata sare soare supa vant varza
  barca bujor camin cires fluier fulgi gaina geana jucarie lampa lemne livada marul moara munte panza pasare perna piatra scara umbra vulpe zapada
  albina bostan caruta clopot covrig cuptor fagure fluture furnica gradina ograda padure papusa pescar strugure toamna
  albastru brutarul castane ciocarlie dulceata fantana felinar fereastra greieri papadie pescari randunica stejarul vioara
  brutarie buburuza cofetar corabie fluturasi gradinar iepurasi lampioane porumbel sanioara trandafir
  bucatarie castraveti curcubeul gradinita lumanari mesteacan privighetoare trandafiri veverita
  bucatarese ceasornicar cofetarie corabierii gradinarul mesteacani portocale
  ceasornicari corabierilor gradinarilor lumanarilor portocalelor trandafirilor
  `,
);

const LANGUAGES: readonly Language[] = [ENGLISH, PORTUGUESE, ITALIAN, ROMANIAN];

/** Tags and entities are kept whole; what is left is replaced a word at a time. */
const TOKEN = /<\/?[a-zA-Z][^<>]*>|&#?\w+;|\p{L}+|\d/gu;

function isAccented(word: string): boolean {
  return /[^\p{ASCII}]/u.test(word);
}

function languageOf(text: string): Language {
  const seen = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  const score = (candidate: Language): number =>
    seen.filter((word) => candidate.markers.has(word)).length;
  return LANGUAGES.reduce((best, next) => (score(next) > score(best) ? next : best));
}

/** FNV-1a: a small stable hash, so each text seeds its own run of choices. */
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (const char of text) value = Math.imul(value ^ (char.codePointAt(0) ?? 0), 0x01000193) >>> 0;
  return value;
}

function matchCase(word: string, like: string): string {
  if (like.length > 1 && like === like.toUpperCase()) return word.toUpperCase();
  const first = like.charAt(0);
  return first === first.toLowerCase() ? word : word.charAt(0).toUpperCase() + word.slice(1);
}

/** The words nearest in length to `original`, never `original` itself. */
function candidates(original: string, words: readonly string[]): readonly string[] {
  const lower = original.toLowerCase();
  const accented = words.filter((word) => isAccented(word) && word !== lower);
  const pool =
    isAccented(original) && accented.length > 0 ? accented : words.filter((word) => word !== lower);
  const distance = (word: string): number => Math.abs(word.length - original.length);
  const nearest = Math.min(...pool.map(distance));
  return pool.filter((word) => distance(word) === nearest);
}

/** Invented text shaped like `text`. A single letter is kept: `a`, `I`, the `s` of `it's`. */
export function standInText(text: string): string {
  const { words } = languageOf(text);
  let state = hash(text);
  const next = (below: number): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * below);
  };
  return text.replace(TOKEN, (token) => {
    if (/^[<&]/.test(token) || /^\p{L}$/u.test(token)) return token;
    if (/^\d$/.test(token)) return String(next(10));
    const pool = candidates(token, words);
    return matchCase(pool[next(pool.length)] ?? '', token);
  });
}

const VOCABULARY: ReadonlySet<string> = new Set(LANGUAGES.flatMap(({ words }) => words));

/** Whether every word of `text` is one `standInText` could have written. */
export function isStandInText(text: string): boolean {
  return (text.match(TOKEN) ?? []).every(
    (token) => !/^\p{L}{2,}$/u.test(token) || VOCABULARY.has(token.toLowerCase()),
  );
}

/** A provider's response with its prose replaced and every other value kept. */
export function standInProse(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(standInProse);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([name, child]: [string, unknown]) => [
      name,
      typeof child === 'string' && PROSE_FIELDS.has(name)
        ? standInText(child)
        : standInProse(child),
    ]),
  );
}
