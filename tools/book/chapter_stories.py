"""chapter_stories.py: one short story at the end of each chapter of Books 1 to 4 ("A story to keep").

Each is a fresh retelling of an old, well-known story, with where it comes from and one line on how it
fits the chapter. build_series.py puts it just before the chapter's closing box.
Titles never name a person.
"""

STORIES = {
    # ---------- Book 1: Know Yourself Kindly
    'self-1-then': ('The frog in the well', [
        'A frog lived at the bottom of an old well. One day a great sea turtle came by, and the frog called up to it. “Look how good I have it! I can hop along the edge, rest in the cracks between the stones and splash in my little pool. Come down and see.”',
        'The turtle tried, but its leg got stuck before it was halfway in. So it told the frog about the sea instead. A thousand miles across, it said, and deeper than anyone has measured. Floods don’t raise it and droughts don’t lower it.',
        'The frog went quiet. It had never imagined anything bigger than its well.',
    ], 'A story from the Chinese philosopher Zhuangzi.',
     'Each of us grew up in a well of some size. Seeing its walls is not an insult to where you came from. It is how you start to see past them.'),

    'self-2-now': ('The tree nobody wanted', [
        'A master carpenter and his student walked past an enormous oak. It was so wide that thousands of oxen could rest in its shade, and crowds came just to look at it. The carpenter didn’t even slow down.',
        '“Worthless wood,” he told his student. “Make a boat from it and the boat sinks. Make a door and it oozes sap. That is why nobody has cut it down.”',
        'That night the tree came to him in a dream. “Fruit trees are useful,” it said, “so people climb them and break their branches. Their usefulness wears them out early. I stayed useless to you on purpose, and that is how I grew this big.”',
    ], 'A story from the Chinese philosopher Zhuangzi.',
     'A trait that doesn’t fit one person’s plan for you may be the very thing that lets you grow. Different wiring is not wrong wiring.'),

    'self-3-next': ('Pebble by pebble', [
        'A thirsty crow found a tall pitcher with a little water at the bottom. It pushed its beak in as far as it could, but the water was out of reach. It tried tipping the pitcher over, but the pitcher was too heavy.',
        'So the crow picked up a pebble and dropped it in. Then another, and another. Each one raised the water only a tiny bit, and for a long time it looked like nothing was happening.',
        'The crow kept going. Pebble by pebble, the water rose, until at last the crow could drink.',
    ], 'A fable told by Aesop in ancient Greece.',
     'One small step rarely looks like much. Enough of them, done on ordinary days, add up to the change you were hoping for.'),

    'understanding-1-feelings': ('Heaven and hell', [
        'A proud warrior came to an old teacher and demanded, “Tell me what heaven and hell are.”',
        'The teacher looked him up and down. “You? You look too dull to understand anything. Why should I waste my time?”',
        'The warrior’s face went red. He reached for his sword, ready to strike.',
        '“That,” said the teacher calmly, “is hell.”',
        'The warrior froze. He saw what had just taken hold of him, and he let go of the sword and bowed his head.',
        '“And that,” said the teacher, “is heaven.”',
    ], 'A traditional Zen story from Japan.',
     'A feeling you can notice and name has less power to steer you. The moment you see it is the moment you get a choice.'),

    'understanding-7-worth': ('The bowl mended with gold', [
        'Long ago in Japan, the story goes, a ruler dropped his favorite tea bowl and it cracked. He sent it away to be fixed, and it came back held together with ugly metal staples. It worked, but it no longer looked like something he loved.',
        'So craftsmen tried another way. They joined the broken pieces with lacquer mixed with gold. Where the cracks had been, thin bright lines now ran across the bowl.',
        'People came to treasure bowls like this. The mending was not hidden. It became part of the bowl’s beauty and its story.',
    ], 'An old Japanese story behind kintsugi, the art of repairing pottery with gold.',
     'Your mistakes and hard times are not the end of your worth. The places where you have mended can be part of what makes you you.'),

    'understanding-14-personality': ('The ship rebuilt plank by plank', [
        'The people of Athens kept the ship of their great hero Theseus in the harbor for hundreds of years. Whenever a plank rotted, they took it out and put in a new, strong one.',
        'After a long time, not one of the original planks was left. So the philosophers argued: is this still the same ship?',
        'Some said no, every piece is different. Others said yes, it has the same shape, the same name and the same story, and it changed so slowly that it never stopped being itself.',
    ], 'A puzzle recorded by the Greek writer Plutarch.',
     'People change like that ship, a little at a time. You can grow and still be you, and so can the people around you.'),

    'understanding-9-minds': ('You are not a fish', [
        'Two friends were strolling across a bridge over a river. One of them looked down and said, “See how the little fish dart about wherever they please. That is what fish enjoy.”',
        'His friend liked to argue. “You are not a fish,” he said. “How do you know what fish enjoy?”',
        '“You are not me,” the first one answered. “How do you know what I know?”',
        'They went back and forth. In the end the first friend smiled. “I know it,” he said, “from standing here on the bridge, watching them.”',
    ], 'A conversation recorded by the Chinese philosopher Zhuangzi.',
     'No one can see inside another mind. But we can stand close, watch kindly and ask. Meeting in the middle starts with being curious instead of certain.'),

    # ---------- Book 2: Heal and Steady
    'understanding-2-stress': ('Let the water settle', [
        'A teacher and his student were walking a long way on a hot day. The teacher was thirsty, so they stopped by a small stream, and the student went to fill a cup.',
        'Just then a cart rolled through the water. The stream turned brown with mud. “We can’t drink this,” the student said.',
        'They sat in the shade for a while. When the student went back, the mud had sunk to the bottom, and the water was clear again. He hadn’t done anything to it. He had only waited.',
    ], 'A story often told about the Buddha and his student Ananda.',
     'A stirred-up mind clears the same way. Stepping back and resting is not giving up. It is how the mud settles.'),

    'understanding-13-anger': ('The empty boat', [
        'A man was rowing across a river in the fog when another boat came drifting out of the mist and bumped hard into his.',
        'He turned around, ready to shout. Then he saw the boat was empty. It had come loose from its rope and floated downstream. His anger drained away. There was no one to be angry at.',
        'But if someone had been sitting in that boat, he would have yelled at them to watch where they were going, and kept yelling until they answered.',
    ], 'A story from the Chinese philosopher Zhuangzi.',
     'The bump was the same either way. What changed was the story about who did it and why. Checking that story is one of the best ways to cool the hot minutes.'),

    'understanding-16-worry': ('Who can say?', [
        'An old farmer lived near the border. One day his horse ran away. The neighbors said, “What bad luck.” The farmer said, “Who can say?”',
        'A few months later the horse came home, bringing a fine wild horse with it. “What good luck,” said the neighbors. “Who can say?” said the farmer.',
        'His son tried to ride the wild horse, fell and broke his leg. “What bad luck.” “Who can say?”',
        'Then war came, and the young men of the village were taken to fight. The son, with his broken leg, stayed home safe.',
    ], 'An old Chinese tale from a book called the Huainanzi.',
     'Worry tells us it knows how things will turn out. Most of the time, it doesn’t. You are allowed to wait and see.'),

    'understanding-8-loss': ('The mustard seed', [
        'A young mother named Kisa Gotami lost her little boy to illness. Wild with grief, she carried him from house to house, begging for a medicine to bring him back.',
        'At last she came to a wise teacher. He said gently, “Bring me a handful of mustard seeds. But they must come from a home where no one has ever died.”',
        'She went door to door. Everyone was kind, and everyone would gladly give her seeds. But in every home someone had lost a parent, a child, a husband or a friend.',
        'By evening her hands were empty. She was not alone in her grief, and she finally let herself mourn.',
    ], 'A story from the early Buddhist tradition.',
     'Loss can make us feel like the only one. It is something nearly every home has known, and sharing it is part of how we carry it.'),

    'understanding-11-healing': ('Still carrying her', [
        'Two monks were walking along a muddy road after a heavy rain. At a crossing deep in mud, they met a young woman in a silk robe who could not get across.',
        'The older monk simply picked her up, carried her through the mud and set her down on the other side. Then the two monks walked on in silence.',
        'Hours later the younger monk could hold it in no longer. “Monks aren’t supposed to touch women. How could you carry her like that?”',
        '“I put her down back at the crossing,” said the older monk. “Are you still carrying her?”',
    ], 'A traditional Zen story from Japan.',
     'Old hurts can be like that. The moment passed long ago, but we keep picking it back up. Healing often starts with noticing what you are still carrying, and setting it down a little at a time, when you are ready.'),

    'understanding-6-change': ('Tied to the mast', [
        'Sailing home after a long war, the hero Odysseus learned that his ship would pass the Sirens. Their song was so beautiful that sailors who stopped to listen never made it home.',
        'Odysseus wanted to hear it, but he knew he would not be able to resist. So before they got close, he made a plan. He gave his crew wax for their ears. Then he had them tie him to the mast and told them, “Whatever I say when we pass, don’t untie me.”',
        'When the song came, he begged to be let go. The crew rowed on. The ship sailed safely past.',
    ], 'From the Odyssey, the ancient Greek poem by Homer.',
     'He didn’t trust his willpower in the moment. He set things up ahead of time instead. A kind setup does the same for any change you want to make.'),

    'understanding-10-values': ('So many things I don’t need', [
        'The philosopher Socrates lived simply. He walked barefoot and wore the same plain cloak in every season.',
        'One day he walked through the busy market in Athens. Stall after stall was piled high with fine clothes, jewelry, perfumes and fancy goods, and sellers called out to everyone passing by.',
        'Socrates looked at it all for a long time. Then he said, “How many things there are in the world that I don’t need.”',
        'He wasn’t scolding anyone. He was glad. He already knew what mattered to him: good friends, good questions and living honestly.',
    ], 'Told about Socrates by the ancient writer Diogenes Laertius.',
     'Knowing what you value makes a lot of choices simpler. It also makes it easier to let go of things you never really wanted.'),

    # ---------- Book 3: Understanding Each Other
    'chapter-1': ('The cook and the ox', [
        'A cook was preparing an ox for a great feast. He moved so smoothly that it looked like a dance, and the king stopped to watch in wonder. “How did you get so skilled?”',
        'The cook put down his knife. “A good cook changes his knife once a year, because he cuts. An ordinary cook changes it once a month, because he hacks. I have used this knife for nineteen years, and it is still sharp.”',
        '“When I started, all I saw was the whole ox. Now I feel for the natural spaces between the joints and let the blade follow them. When I reach a hard spot, I slow down, look carefully and go gently.”',
    ], 'A story from the Chinese philosopher Zhuangzi.',
     'Two people get out of tune when they push against each other’s grain. Slowing down and feeling for the other person’s pace works better than forcing.'),

    'understanding-4-communication': ('The wind and the sun', [
        'The North Wind and the Sun argued about which of them was stronger. They saw a traveler walking along a road and agreed on a test: whoever could get his coat off him would win.',
        'The Wind went first. It blew harder and harder, but the colder it got, the tighter the man wrapped his coat around himself.',
        'Then the Sun came out and simply shone. The air grew warm. The traveler loosened his coat, then took it off and sat down in the shade.',
    ], 'A fable told by Aesop in ancient Greece.',
     'Pushing hard makes people hold on tighter. Warmth makes it safe to open up. The same is true of how we talk to each other.'),

    'understanding-3-seeing': ('The lost axe', [
        'A man lost his axe and suspected his neighbor’s son had stolen it.',
        'He began to watch the boy. The way the boy walked looked like a thief’s walk. His face looked like a thief’s face. Even the way he said hello sounded guilty. Everything he did, the man thought, was the act of a thief.',
        'A few days later the man was digging in his garden and found the axe right where he had left it.',
        'The next time he saw his neighbor’s son, the boy walked, looked and talked just like any other boy.',
    ], 'A story from the Liezi, an ancient Chinese book.',
     'Nothing about the boy changed. Only the story in the man’s head did. Once we decide what someone is, we tend to see proof everywhere.'),

    'understanding-5-belonging': ('The porcupines in winter', [
        'On a bitter cold day, a group of porcupines huddled close together to share their warmth.',
        'But as soon as they got close, they pricked each other with their quills, and they moved apart. Then the cold drove them back together, and again they got pricked.',
        'They went back and forth like this until they found just the right distance: close enough to keep each other warm, and far enough apart not to hurt each other.',
    ], 'A parable by the German philosopher Arthur Schopenhauer.',
     'We need each other, and we can still get poked. Belonging isn’t about having no space between you. It is about finding the distance where you both stay warm.'),

    'understanding-15-love': ('Because it was him, because it was me', [
        'In France, more than four hundred years ago, a writer named Michel de Montaigne had one very close friend. They met by chance at a crowded city festival and felt from the first conversation as if they had always known each other.',
        'Their friendship lasted only a few years before his friend died young. Montaigne missed him for the rest of his life.',
        'Later, he tried to put into words why they had been so close. He wrote and rewrote, and finally settled on this: “Because it was him. Because it was me.”',
    ], 'From the essay “On Friendship” by Michel de Montaigne.',
     'Love comes in many forms, and at its heart is being known. Sometimes the truest reason for loving someone is simply who you both are.'),

    'understanding-17-groups': ('The blind men and the elephant', [
        'A king once brought several men who had been blind from birth to touch an elephant, and asked each of them what an elephant is like.',
        'The man who felt the ear said, “An elephant is like a big basket.” The one who felt a tusk said, “No, it’s like a plow.” The one who felt the trunk said, “It’s like a pole.” One who touched a leg said, “It’s a pillar.” The one holding the tail said, “It’s a brush.”',
        'Soon they were shouting, each certain the others were wrong. Every one of them was describing something true. None of them had the whole elephant.',
    ], 'A parable from India, told in early Buddhist, Jain and Hindu writings.',
     'Groups often argue like this. Before we decide the other side is wrong, it helps to ask which part of the elephant they are touching.'),

    'understanding-12-helping': ('The king and the seabird', [
        'A rare seabird once landed outside a royal city. The king was delighted. He had it brought to the temple and gave it the finest welcome he knew.',
        'He had musicians play grand music for it. He set out fine wine and the best meat from his own table.',
        'But the bird was frightened and confused. It wouldn’t eat a bite or drink a sip, and in three days it was gone.',
        'The king had cared for the bird the way he would want to be cared for, not the way a seabird needs: open water, quiet and small fish.',
    ], 'A story from the Chinese philosopher Zhuangzi.',
     'Kind help starts with asking what the other person needs. Giving them what we would want, however lovingly, can miss them entirely.'),

    # ---------- Book 4: Share the Load
    'preface': ('The belly and the limbs', [
        'One day the hands, feet and mouth grew tired of their work. “We do everything,” they grumbled. “The belly just sits there and gets fed. Let’s stop and see how it likes that.”',
        'So the hands stopped carrying food, the mouth stopped chewing, and the feet stayed put.',
        'Within days the hands were shaky, the feet were weak and the mouth was dry. Only then did they understand. The belly had been quietly working the whole time, turning food into the strength that kept every one of them going.',
    ], 'A fable told by Aesop in ancient Greece.',
     'The work nobody sees is still work, and everything else rests on it. Noticing it is the first step to sharing it fairly.'),

    'chapter-2': ('The horse and the donkey', [
        'A man set out on a journey with a horse and a donkey. He loaded all of his heavy bags onto the donkey, while the horse walked along carrying nothing.',
        'After a while the donkey said, “Please, take some of this. It’s too much for me alone.” The horse tossed its head. “That’s your job, not mine.”',
        'The donkey struggled on until it fell to the road and could go no farther. So the man moved the whole load onto the horse, and the horse carried all of it the rest of the way.',
    ], 'A fable told by Aesop in ancient Greece.',
     'A way of sharing work that wears one person out doesn’t last, and in the end it costs everyone. Fair now is easier than all of it later.'),

    'chapter-3': ('Three in the morning', [
        'A man kept a group of monkeys and fed them chestnuts every day. One morning he told them, “From now on, you will get three in the morning and four in the evening.”',
        'The monkeys were furious. They screeched and jumped up and down.',
        '“All right, all right,” said the man. “You will get four in the morning and three in the evening.”',
        'The monkeys were thrilled. They had the same seven chestnuts a day as before. Only the way they saw it had changed.',
    ], 'A story from the Chinese philosopher Zhuangzi.',
     'A big reaction isn’t always about the thing in front of us. How we look at it, and what we brought into the room, can change everything.'),

    'chapter-4': ('Two ears and one mouth', [
        'In ancient Athens, a philosopher named Zeno taught his students on a painted porch in the city’s market.',
        'One day a young man joined them who would not stop talking. He interrupted, he argued, and he answered questions before anyone had finished asking them.',
        'At last Zeno turned to him. “We were given two ears,” he said, “and only one mouth, so that we would listen twice as much as we speak.”',
    ], 'Told about Zeno by the ancient writer Diogenes Laertius.',
     'Before we can agree on what is fair, each of us needs to be heard. Letting words land before answering is a kind of listening with both ears.'),

    'chapter-5': ('When the lamp goes out', [
        'The Roman writer Seneca had a nightly habit. When the lamp was put out and the house went quiet, he went back over his whole day.',
        'He asked himself: what did I do well today? Where did I fall short? Was I too harsh in that argument? Did I give advice to someone who wasn’t ready to hear it?',
        'He wasn’t trying to punish himself. When he found a mistake, he would tell himself, “See that you don’t do that again. This time, I forgive you.” Then he slept, he said, more peacefully than ever.',
    ], 'From the Roman philosopher Seneca’s writing on anger.',
     'A regular look back works best when it is honest and kind at the same time. Notice it, learn from it, forgive it and move on.'),

    'afterword': ('Planting for someone else', [
        'A traveler walking along a road saw an old man planting a carob tree.',
        '“How long until that tree bears fruit?” the traveler asked.',
        '“Seventy years,” said the old man.',
        'The traveler laughed. “Do you really think you’ll live another seventy years to eat from it?”',
        'The old man kept digging. “When I came into this world, I found carob trees full of fruit. Those who came before me planted them for me. Now I am planting for those who come after.”',
    ], 'An old story from the Jewish tradition, found in the Talmud.',
     'Much of what we have been given was planted by people we will never meet. Every kindness you plant can feed someone long after.'),
}
