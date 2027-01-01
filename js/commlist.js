// The commentaries: quick facts, background, and finding the note for a verse. Used by commentary.js; no imports, so
// test.html can check it. Keep each one fair about tradition and reputation. Fields:
//   kind (KINDS badge), view (tradition), style, covers, good (good for), mind (keep in mind),
//   notes: 'passage' = a note runs until the next one; 'spot' = scattered notes, each on one verse only
export const COMMENTARIES = [
  { id: 'matthew-henry', kind: 'classic', view: 'Reformed (Puritan)', style: 'devotional', covers: 'Nearly the whole Bible', notes: 'passage',
    good: 'applying a passage to life and prayer; preaching',
    mind: 'not a technical work; Romans–Revelation were finished by others',
    name: 'Matthew Henry', when: '1708–1710', about: `<b>Matthew Henry</b> (1662–1714), English Nonconformist (Presbyterian) minister. Devotional and practical: it explains the text and then draws out lessons for life and prayer, in the Reformed/Puritan tradition. He died after reaching Acts; Romans–Revelation were finished by other ministers from his notes. One of the most widely read commentaries in English, loved by preachers (Whitefield and Spurgeon praised it); valued more for application than for technical scholarship.` },
  { id: 'jamieson-fausset-brown', kind: 'ref', view: 'Evangelical (Anglican and Presbyterian)', style: 'concise, verse by verse', covers: 'Whole Bible',
    good: 'a quick, solid answer on what a verse means',
    mind: 'some history and textual details are dated',
    name: 'Jamieson-Fausset-Brown', when: '1871', about: `<b>Robert Jamieson, A. R. Fausset and David Brown</b>, Scottish and Irish Protestant scholars (Church of Scotland, Church of Ireland, Free Church of Scotland). Concise, verse-by-verse notes on wording, history and meaning, from a conservative evangelical viewpoint. Long regarded as a reliable compact commentary; some historical and textual details are dated.` },
  { id: 'adam-clarke', kind: 'classic', view: 'Methodist (Arminian)', style: 'long and learned', covers: 'Whole Bible',
    good: 'languages and history; a non-Calvinist reading',
    mind: 'a few unusual personal views',
    name: 'Adam Clarke', when: '1810–1826', about: `<b>Adam Clarke</b> (1762–1832), British Methodist preacher and scholar. Very learned for its day (languages, history, science). Wesleyan-Arminian theology (on election, free will and holiness), and some views of his own that most readers don't share (e.g. that the serpent of Genesis 3 was an ape-like animal; he also rejected the "eternal sonship" of Christ while affirming his full deity). Respected, especially in Methodist and Holiness churches.` },
  { id: 'john-gill', kind: 'classic', view: 'Baptist (strongly Calvinist)', style: 'very detailed', covers: 'Whole Bible',
    good: 'something on nearly every verse; Jewish sources',
    mind: 'reads the text through a firm Calvinist system',
    name: 'John Gill', when: '1746–1763', about: `<b>John Gill</b> (1697–1771), English Particular (Calvinistic) Baptist pastor. A very long, thorough exposition of the whole Bible, with unusual use of Jewish and rabbinic sources. Strongly Calvinist; often called hyper-Calvinist (a label that's debated). Admired for learning and detail; critics find it heavily systematic and sometimes over-spiritualizing.` },
  { id: 'barnes', kind: 'classic', view: 'Presbyterian (moderately Calvinist)', style: 'clear and practical', covers: 'New Testament',
    good: 'plain explanations when a verse is confusing',
    mind: 'written for 1800s Sunday-school teachers',
    name: 'Albert Barnes', when: '1832–1851', about: `<b>Albert Barnes</b> (1798–1870), American (New School) Presbyterian pastor. New Testament notes written for Sunday-school teachers and families: clear, practical, moderately Calvinist. Very widely used in the 1800s and still valued for clarity.` },
  { id: 'john-calvin', kind: 'ref', view: 'Reformed', style: 'careful explanation', covers: 'Most of the Bible', notes: 'passage',
    good: 'following the writer\'s argument; respected well beyond Reformed churches',
    mind: 'firm on predestination, sacraments and church order',
    name: 'John Calvin', when: '1540–1564', about: `<b>John Calvin</b> (1509–1564), Reformer in Geneva and the leading figure of Reformed theology. Commentaries on most books (not Revelation and some of the Old Testament). Plain, grammatical-historical exegesis that avoids allegory. (His own Latin translation of each verse, printed beside the English in this edition, is left out here.) Respected as an interpreter well beyond Reformed churches, though readers differ with his views on predestination, the sacraments and church order.` },
  { id: 'keil-delitzsch', kind: 'ref', view: 'Lutheran (conservative)', style: 'technical, from the Hebrew', covers: 'Old Testament', notes: 'passage',
    good: 'Hebrew wording and Old Testament detail',
    mind: 'heavy reading; archaeology is dated',
    name: 'Keil & Delitzsch', when: '1861–1875', about: `<b>C. F. Keil and Franz Delitzsch</b>, German Lutheran Old Testament scholars. Old Testament only. Technical and based on the Hebrew, written as a conservative answer to the higher criticism of their time. Still treated as a standard conservative reference on the Old Testament, though dated in places on archaeology and language.` },
  { id: 'tyndale', kind: 'ref', view: 'Evangelical (modern)', style: 'short study-Bible notes', covers: 'Whole Bible',
    good: 'a first look: background and modern scholarship in a few lines',
    mind: 'brief, so it often skips the debate',
    name: 'Tyndale Open Study Notes', when: '2017', about: `<b>Tyndale House Publishers</b>, released free under CC BY-SA 4.0 (adapted from the study notes of the NLT Study Bible, by a team of evangelical scholars). Modern, concise study-Bible notes that reflect current scholarship, history and archaeology from a broadly evangelical viewpoint. Text © Tyndale House Publishers, CC BY-SA 4.0.` },
  { id: 'pnt', kind: 'simple', view: 'Restoration Movement (Churches of Christ)', style: 'short notes', covers: 'New Testament',
    good: 'a quick, easy explanation',
    mind: 'reflects its own view of baptism and church order',
    name: "People's New Testament", when: '1891', about: `<b>B. W. Johnson</b> (1833–1894), Restoration Movement (Disciples of Christ / Churches of Christ). Short notes for ordinary readers. Reflects Restoration convictions, e.g. baptism for the forgiveness of sins and New Testament church patterns.` },
  { id: 'family', kind: 'simple', view: 'Evangelical (Congregationalist)', style: 'brief devotional', covers: 'New Testament',
    good: 'family reading',
    mind: 'not a scholarly work',
    name: 'Family Bible Notes', when: 'c. 1850', about: `Brief devotional notes on the New Testament for family reading, published by the American Tract Society (usually credited to <b>Justin Edwards</b>, a Congregationalist minister). Simple and evangelical; not a scholarly work.` },
  { id: 'burkitt', kind: 'classic', view: 'Anglican (Puritan-leaning)', style: 'devotional', covers: 'New Testament', notes: 'passage',
    good: 'practical lessons drawn from each passage',
    mind: 'older English; not technical',
    name: 'William Burkitt', when: '1700', about: `<b>William Burkitt</b> (1650–1703), Church of England vicar with Puritan sympathies. Expository notes on the New Testament: a paragraph of explanation, then practical observations. Popular in the 1700s; devotional rather than technical.` },
  { id: 'abbott', kind: 'simple', view: 'Congregationalist', style: 'short notes', covers: 'New Testament',
    good: 'simple explanations',
    mind: 'little known today',
    name: 'Illustrated New Testament (Abbott)', when: '1870s', about: `Popular-level New Testament notes by the <b>Abbott</b> family of American Congregationalist writers (John S. C. Abbott and Jacob Abbott). Short explanations for general readers. Not widely cited today. (Authorship details here are from the SWORD module's description; not verified.)` },
  { id: 'geneva', kind: 'special', view: 'Reformed (1500s)', style: 'short margin notes', covers: 'Nearly the whole Bible',
    good: 'how early English Protestants read a verse',
    mind: 'sharply anti-Catholic in places',
    name: 'Geneva Bible notes', when: '1560/1599', about: `Notes from the <b>Geneva Bible</b>, made by English Protestant exiles in Calvin's Geneva. Strongly Reformed and often sharply anti-Catholic. The Bible of Shakespeare, the Puritans and the Pilgrims; King James disliked its notes, which is partly why the KJV was printed without any. Short and of real historical interest.` },
  { id: 'scofield', kind: 'view', view: 'Dispensational', style: 'reference notes', covers: 'Whole Bible (scattered)', notes: 'spot',
    good: 'the dispensational view of prophecy, Israel and the church',
    mind: 'very influential, but many traditions reject its framework',
    name: 'Scofield Reference Notes', when: '1917', about: `<b>C. I. Scofield</b> (1843–1921), American Congregationalist pastor. The notes that spread <b>dispensationalism</b>: a sharp distinction between Israel and the church, a pre-tribulation rapture, and the "gap theory" of Genesis 1. Enormously influential in American fundamentalism and evangelicalism; covenant theologians, Catholics, Orthodox and many others reject its framework. Read it as one school's view.` },
  { id: 'dtn', kind: 'special', view: 'Plymouth Brethren', style: 'translation notes', covers: 'Whole Bible (scattered)', notes: 'spot',
    good: 'wording and the Greek or Hebrew',
    mind: 'explains words, not meaning',
    name: 'Darby translation notes', when: '1871–1890', about: `<b>John Nelson Darby</b> (1800–1882), a founder of the Plymouth Brethren and of dispensationalism. These are the footnotes to his own literal translation: mostly about wording and the Greek/Hebrew, with little theology.` },
  { id: 'tfg', kind: 'classic', view: 'Restoration Movement', style: 'Gospel harmony with comments', covers: 'Gospels and Acts',
    good: 'the life of Jesus across all four Gospels',
    mind: 'a blended story, not one Gospel at a time',
    name: 'The Fourfold Gospel', when: '1914', about: `<b>J. W. McGarvey and Philip Y. Pendleton</b>, Restoration Movement scholars. The four Gospels woven into one narrative with comments (plus McGarvey on Acts). Careful and conservative; respected in its tradition.` },
  { id: 'catena', kind: 'special', view: 'Catholic (Church Fathers)', style: 'collected quotations', covers: 'Gospels', notes: 'passage',
    good: 'how the early church read the Gospels',
    mind: 'a collection, so the voices differ',
    name: 'Catena Aurea (Aquinas)', when: 'c. 1263', about: `<b>Thomas Aquinas</b> (1225–1274), Catholic theologian, gathered quotations from the Church Fathers (Greek and Latin) on each verse of the four Gospels. A window into how the early church read the Gospels; Catholic in outlook, and valued across traditions for its patristic sources. (English translation edited by John Henry Newman, 1841.)` },
  { id: 'lightfoot', kind: 'special', view: 'Puritan Hebrew scholar', style: 'Jewish background', covers: 'Gospels',
    good: 'customs and sayings from Jewish sources',
    mind: 'many of those sources are later than the New Testament',
    name: 'John Lightfoot', when: '1658–1674', about: `<b>John Lightfoot</b> (1602–1675), English Puritan and Hebrew scholar (member of the Westminster Assembly). Lights up the Gospels and a few other books from the Talmud and rabbinic writings. Specialized and pioneering; modern scholars use these sources more cautiously (many are later than the New Testament).` },
  { id: 'luther', kind: 'special', view: 'Lutheran', style: 'sermons and selections', covers: 'Selected passages (Galatians, Gospels)', notes: 'passage',
    good: 'law, gospel and faith, in a vivid voice',
    mind: 'covers only some passages',
    name: 'Martin Luther (selections)', when: '1500s', about: `<b>Martin Luther</b> (1483–1546), the German Reformer. Selected passages only, not a full commentary. Vivid and personal, centered on law and gospel and justification by faith alone.` },
];
// Quick key to what sort of work it is. Not a grade: it sums up the "about" text above.
export const KINDS = {
  ref: ['Reference', 'solid, widely respected explanation; start here'],
  classic: ['Classic', 'well-loved older work; strong, but with its own slant and dated in places'],
  simple: ['Simple', 'short and easy; not scholarly'],
  special: ['Specialized', 'one kind of help: history, wording, or a single voice'],
  view: ['One view', 'argues for one school of thought that others dispute'],
};
export const commById = id => COMMENTARIES.find(c => c.id === id) || COMMENTARIES[0];
// Order in the picker: references first, then classics, simple, specialized.
export const ORDER = ['tyndale', 'jamieson-fausset-brown', 'john-calvin', 'keil-delitzsch', 'matthew-henry', 'barnes', 'adam-clarke', 'john-gill', 'burkitt', 'tfg', 'pnt', 'family', 'abbott', 'catena', 'luther', 'lightfoot', 'geneva', 'dtn', 'scofield'];

// The note for verse v in a list of [verse, words, ...]: {from, to, words}, or with near: true the closest one.
export function noteFor(list, v, notes) {
  let hit = null, near = null;
  for (let i = 0; i < list.length; i += 2) {
    const from = list[i], to = i + 2 < list.length ? list[i + 2] - 1 : null, n = { from, to, words: list[i + 1] };
    if (from === v || (from && notes === 'passage' && from <= v && (to == null || v <= to))) hit = n;
    if (!near || Math.abs(from - v) < Math.abs(near.from - v)) near = n;
  }
  return hit || (near && { ...near, near: true });
}
