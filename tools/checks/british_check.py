#!/usr/bin/env python3
"""british_check.py: no British word, spelling, idiom or grammar in anything a reader sees (owner, Dec 2026: "make sure that
there is absolutely no trace of british wording ... this type of wording should never exist").

    python3 tools/checks/british_check.py            checks every built book, cover, ebook and the Amazon listing words
    python3 tools/checks/british_check.py FILE...    checks these files (.pdf, .epub, .html, .txt, .json, .py)

It reads what is actually printed (the text of the PDFs and EPUBs), so it catches British wording whichever source file
it came from. Exit 1 and a list (title, page, the words around it) when anything is found. A phrase that is American in
one place and British in another ("a quiz" at school is fine, "the pub quiz" is not) is listed in FLAG with the American
uses it must not catch; when one is truly fine where it stands, add its exact words to ALLOW with the reason.

tools/book/kdp_audit.py and tools/kids/check_pdfs.py run this check, so a book with British wording fails its audit.
"""
import glob
import json
import os
import re
import subprocess
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'book'))

# (regex, what to write instead). Case-insensitive, matched on text with line breaks joined.
FLAG = [
    # idioms and phrases
    (r'\bin two minds\b', 'of two minds'), (r'\bpinch of salt\b', 'grain of salt'),
    (r'\b(?:in|into) (?:the|a|your|my|our|his|her|their) diary\b(?! stud)', 'on the calendar'), (r'\b(?:check|checked|checking|put|puts|pop|popped|block|blocked|clear|cleared|consult|look in|looked in) (?:the |my |your |our |his |her |their |a )?(?:shared |family |work |kitchen )?diar(?:y|ies)\b(?! (?:stud|entr|method|data|record|survey|design|research))|\bdiar(?:y|ies) (?:is|are|was|were|looks) (?:full|packed|busy|clear|empty|rammed)\b|\bdiary (?:clash|date|slot|invite|invitation)\w*\b|\b(?:shared|family|work|kitchen|wall|desk|office|pocket) diar(?:y|ies)\b|\bin (?:the|my|your|our|his|her|their) diaries\b', 'calendar (a diary is a journal only)'),
    (r'\bhave a rant\b|\bhaving a rant\b|\ba rant\b', 'vent'), (r'(?<![’\'])(?<!body )(?<!the )(?<!a )\bclock(?:ed|s)?\b(?! (?:in|out|time|face|hand|ticks?|tower|radio))(?=\s+(?:it|that|this|him|her|them|the|how|what|when|who))', 'notice'),
    (r'(?<!\ba )(?<!\bthe )\b(?:float|hang|mov|carr(?:y|ie)|mess(?!age)|ly|lie|run|sit(?!e)t?|stand|wander|rush|walk|kick|bounc|leav|throw|chuck|potter|faff|muck|fool|loung|loll|lay)\w*(?: (?:it|them|things|stuff|him|her))? about\b(?! (?:\d|a |an |the |how|what|why|who|it\b|this|that|her|his|their|our|your|my|me|you|him|them|us|being|having|getting|making|feeling|anything|something|everything|nothing|ten|twenty|thirty|forty|fifty|half|an?\b|one|two|three|four|five|six|seven|eight|nine))', 'around'),
    (r'\bswim(?:ming|s)? a length\b', 'swim a lap'), (r'\b(?:go|goes|going|went|gone) down (?:well|better|badly|best|fine|a treat)\b', 'go over well'),
    (r'\bshall (?:we|i)\b', 'should we / should I / want to'), (r'\bshan[’\']t\b', "won't"),
    (r'\b(?:a|the|for a|for) curry\b', 'Indian food'), (r'\bpub quiz\b|\b(?:the|a) (?:\w+ )?quiz night\b|\bwent to a quiz\b|\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday) quiz\b', 'trivia night'),
    (r'\bbird hut\b|\bnature reserve\b', 'bird blind / nature preserve'), (r'\bcop(?:y|ied|ies) (?:\w+ )?in\b(?= (?:on|to)\b|[.,])', 'copy someone on'),
    (r'\bmoving country\b|\bmove country\b', 'move to a new country'),
    (r'\b(?:have|has|had|[’\']ve|[’\']d)(?: (?:never|not|just|already|finally|all|both|even|only|really|nearly|since|now|recently))?\s+got (?:used|around|round|away|back|home|into|up|out|better|worse|caught|stuck|lost|married|engaged|involved|tired|bored|angry|upset|sick|hurt|ready|dressed|through|over|past|closer|the hang|off|in the habit|your coat|his coat|her coat|their coats|it right|it wrong|so used|quite used|very used)\b', 'gotten'),
    (r'\bpast papers?\b', 'practice test'), (r'\bthe course (?:I|you|she|he|they) want', 'program'),
    (r'\b(?:big|deep|quick|good|spring) (?:\w+ )?clean\b(?! (?:up|out|slate|break|sheet|shirt|towel|clothes|water|hands|air|lines?))', 'cleaning'),
    (r'\balcohol-free\b', 'non-alcoholic'), (r'\btasted of\b|\btastes of\b|\btaste of (?:cardboard|nothing)\b', 'tasted like'),
    (r'\breading book\b', 'library book'), (r'\bon the (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b', 'on Monday'),
    (r'\bthe damp\b', 'the mold'), (r'\bone-offs?\b', 'one-time'), (r'\btop(?:ping|ped|s)? (?:it |them |him |her )?up\b|\btop-up\b', 'refill / add to'),
    (r'\beye clinic\b', 'eye appointment'), (r'\bput (?:you|me|him|her|them|us) straight\b', 'set you straight'),
    (r'\bclear(?:ing|ed)? the drive\b|\bon the drive\b(?! (?:home|back|over|there|up|down|to|in|out))|\bin the drive\b|\bup the drive\b|\bdown the drive\b', 'driveway'),
    (r'\bthe commonest\b|\bcommonest\b', 'most common'), (r'\bpinny\b|\bpinnies\b', 'pinnie'),
    (r'\bposted (?:it|them|the (?:card|letter|form|check|parcel|package))\b', 'mailed it'),
    (r'\bmates?\b(?! (?:with|for life))', 'friend'), (r'(?<!crowd )(?<!everyone )(?<!audience )(?<!fans )(?<!three )(?<!the )(?<!someone )(?<!everybody )(?<!she )(?<!he )(?<!tidbit )(?<!sugarfoot )\bcheers\b(?! (?:me|you|him|her|them|us|up|on|loudly)\b)', 'thanks'), (r'\bbrilliant\b', 'great'), (r'\breckon(?:s|ed|ing)?\b', 'think'),
    (r'\bfancy (?:a|an|some|going|doing|coming|it)\b|\bdo you fancy\b', 'want'), (r'\bkeen (?:to|on)\b|\bless keen\b|\bmore keen\b|\bnot keen\b', 'eager / willing'),
    (r'\b(?:it[’\']s|all|get it|got it|be|is|are|was|were|getting|get things|got things) sorted\b(?! (?:by|into|in|out|later|alphabetically))|\bsorted out\b', 'taken care of'), (r'\bfortnights?\b|\bfortnightly\b', 'two weeks'),
    (r'\bqueue(?:s|d|ing)?\b', 'line'), (r'\bon holiday\b|\bthe holidays\b(?= (?:at|in) (?:the|a) (?:beach|seaside|coast))|\bsummer holiday\b|\bholidaying\b', 'vacation'),
    (r'\bthe flat\b(?! (?:tire|voice|tone|face|thank|feeling|mood|reply|answer|“|\"))|\ba flat\b(?![,“\"])(?! (?:“|\"|,|tire|tyre|face|voice|rate|fee|line|surface|spot|note|out|no|yes|refusal|reaction|expression|stone|screen|top|road|map|bread|tone|look|sheet|denial|answer|reply|shape|board|sound|afternoon|morning|evening|day|week|mood|feeling|thank|verdict|\\|\w+ly))|\bflatshare\b|\btheir flat\b|\bher flat\b|\bhis flat\b|\bmy flat\b|\bour flat\b|\byour flat\b', 'apartment'),
    (r'\bthe lift\b(?! (?:of|from|in|to))|\btook the lift\b', 'elevator'), (r'\bcar park\b|\bhigh street\b|\bshopping cent(?:re|er)\b|\bthe chemist\b|\bchemist[’\']s\b', 'parking lot / main street / mall / drugstore'),
    (r'\b(?:the|a|recycling|wheelie|kitchen) bins?\b(?! (?:liner|bag|lid))|\bbins out\b|\bbin bags?\b|\bput (?:it|them) in the bin\b', 'trash can'),
    (r'\brubbish\b', 'trash / junk'), (r'\bpost(?:man|men|box|code)\b|\bthe post\b(?! (?:office|it|on|about|that|she|he|they|was|is|said|got|had))|\bin the post\b|\bby post\b|\bletterbox\b', 'mail'),
    (r'\bmobile\b(?! (?:app|device|game|version|data|screen|friendly|phone app|home|unit|clinic))|\bmobile phone\b', 'cell phone / phone'),
    (r'\bring(?:s|ing)? (?:me|you|him|her|them|us|back|round)\b|\brang (?:me|you|him|her|them|us|back|round|to)\b|\bgive (?:me|you|him|her|them|us) a ring\b', 'call'),
    (r'\bat the weekend\b|\bat weekends\b', 'on the weekend'), (r'\bin hospital\b|\bto hospital\b|\bfrom hospital\b|\bout of hospital\b', 'the hospital'),
    (r'\bin future\b', 'in the future'), (r'\bcuppa\b|\bhob\b|(?<!pressure )(?<!slow )\bcooker\b|\bworktop\b|\bkitchen roll\b|\bcling ?film\b|\bwashing[- ]up\b|\bdo the washing\b|\bwashing line\b', 'stove / counter / paper towel / dishes / laundry'),
    (r'\btorch(?:es)?\b(?! (?:song|bearer|relay))', 'flashlight'), (r'\btoilet\b(?! (?:paper|seat|bowl|brush|tank|roll|rolls|training|lid|cleaner|plunger))', 'bathroom'), (r'\bloo\b', 'bathroom'), (r'\bbiscuits?\b', 'cookie'), (r'\bsweets\b', 'candy'),
    (r'\bfizzy drinks?\b|\bsquash\b(?! (?:the|it|them|her|him|my|your|a|an|that|this|those|these|down|into|out))', 'soda'), (r'\bdressing gown\b', 'bathrobe'),
    (r'\bplasters?\b(?= (?:on|for)\b)', 'Band-Aid'), (r'\bdumm(?:y|ies)\b(?= (?:in|out|for))', 'pacifier'), (r'\bcots?\b(?= (?:in|by|next))', 'crib'),
    (r'\blads\b|\bblokes?\b|\bbloody\b|\bblimey\b|\bcheerio\b|\bhiya\b|\bgutted\b|\bknackered\b|\bchuffed\b|\bskint\b|\bfaff(?:ing)?\b|\bdodgy\b|\bcheeky\b|\bsnog\w*\b|\bbits and bobs\b|\bkerfuffle\b|\bwhing\w*\b|\bmoan(?:s|ed|ing)?\b(?! (?:softly|in pain))', 'American word'),
    (r'\blie-in\b', 'sleep in'), (r'\bwind (?:me|you|him|her|them) up\b|\bwinding (?:me|you|him|her|them) up\b|\btake the mick\w*\b|\bthrow a wobbl\w+\b|\bat a loose end\b|\bgo spare\b|\bchock-a-block\b', 'American idiom'),
    (r'\bpost ?code\b|\bring road\b|\broundabouts?\b(?! (?:way|answer))|\bdual carriageway\b|\bcashpoint\b|\bcash point\b|\bcurrent account\b|\bcouncil tax\b|\bbedsit\b|\blodgers?\b|\bestate agents?\b', 'American term'),
    (r'\bCV\b|\bfancy dress\b|\bbank holiday\b|\bdinner lad(?:y|ies)\b|\bschool dinners?\b|\bplaytime\b|\bbreak ?time\b|\bpupils?\b|\byear group\b|\btimetables?\b', 'résumé / costume / recess / students / schedule'),
    (r'\brevis(?:e|ing|ion)\b(?! (?:the|a|an|it|its|their|your|my|our|his|her|this|that|these|those|plan|draft|version|edition|earlier|answers?))|(?<!later )(?<!the )(?<!in )\brevised\b(?! (?:the|a|an|it|its|their|your|my|our|his|her|this|that|these|those|plan|draft|version|edition|terms|forms?|later|and|\d))', 'study'), (r'\bmarks?\b(?= (?:in|on|for) (?:the|a|an|her|his|my|your|their) (?:test|exam|essay|paper|quiz))', 'grade'),
    (r'\bsat (?:an?|the|her|his|my|their) (?:exam|test)\b|\bwas sat\b|\bwere sat\b|\bwas stood\b|\bwere stood\b', 'took the test / was sitting'),
    (r'\bdifferent to\b', 'different from'), (r'\bhave a (?:think|go|bath|shower|wash|lie down|kip|natter|cuppa|nose)\b|\bhad a (?:think|go|bath|shower|wash|kip|natter|nose)\b|\bhave another go\b|\bhad another go\b', 'think / try / take a shower'),
    (r'\bhalf (?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b', 'one-thirty'), (r'\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday) to (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b', 'Monday through Friday'),
    (r'\bjumpers?\b|\btrousers\b|\bwellies\b|\bwaistcoat\b|\bpyjamas\b|\bnappies\b|\bnappy\b|\bprams?\b|\bpushchairs?\b|\btrainers\b', 'sweater / pants / rain boots / pajamas / diaper / stroller / sneakers'),
    (r'\bsell-by\b|\buse-by\b|\bcar boot\b|\bthe boot\b(?= of)|\bpetrol\b|\bmotorway\b|\blorr(?:y|ies)\b|\bpavements?\b|\bkerb\b', 'American term'),
    (r'\bmaths\b|(?<!\.)\buni\b(?!-)|\bfreshers?\b|\bsixth form\b|\bA-levels?\b|\bGCSEs?\b|\bheadteacher\b|\bhead teacher\b|\bhalf-term\b', 'math / college / senior year / principal'),
    (r'\bGP\b|\bA&E\b|\bA and E\b|\bthe surgery\b(?= (?:on|at|for|to)\b)', 'doctor / ER / doctor’s office'), (r'\bnoughts?\b|\bzed\b', 'zero / zee'),
    (r'\bfull stops?\b|\binverted commas\b', 'period / quotation marks'), (r'\btick(?:ed|s|ing)? (?:it |them |each |the )?(?:off|box(?:es)?)\b|\ba tick\b|\bticks\b(?= (?:on|in|next|beside|by))', 'check off / checkmark'),
    (r'\bcupboards?\b', 'cabinet / closet'), (r'\bwardrobes?\b(?! (?:malfunction))', 'closet'), (r'\bdrawing pins?\b|\brubbers?\b(?= (?:and|to|on|for))', 'thumbtack / eraser'),
    (r'\bfootball (?:pitch|kit|boots|shirt|match|club)\b|\bthe pitch\b(?! (?:of|is|was|goes|went|rises|drops))|\bfixtures?\b(?= (?:list|on|for))|\bkit\b(?= (?:bag|for (?:football|soccer|practice|PE)))', 'soccer field / uniform'),
    (r'\bproper (?:dinner|meal|job|chat|look|sleep|night|breakfast|lunch|cup|holiday|conversation|go|break)\b', 'real'),
    (r'\bdear\b(?= (?:to (?:buy|run|fix)|for what))', 'expensive'), (r'\bparcels?\b', 'package'), (r'\bback garden\b|\bfront garden\b|\bin the garden\b(?= (?:with|playing|kicking))', 'yard'),
    (r'\bmum\b|\bmummy\b|(?<!\\)\bnan\b|\bgrandad\b|\btelly\b|\bquid\b|\bfiver\b|\btenner\b|\b(?:feel|feels|feeling|felt|is|was|been|looks?|looking|seems?|bit|very|quite|still) poorly\b(?! (?:\w+ed|understood|written|made|done|paid|lit|chosen|known|run|kept|thought|built))|\badverts?\b|\bcrisps\b|\bbiro\b|\bsellotape\b|\bhoover\w*\b|\b(?:order(?:ed|ing)?|get|got|getting|grab|grabbed|have|had|having|fetch|fetched|chinese|indian|thai|curry|pizza|friday|saturday|cheap|local) (?:a |the )?takeaways?\b|\btakeaway (?:food|menu|meal|night|pizza|coffee|curry|cup|container|box|boxes)\b|\brota\b', 'American word'),
    (r'\bthe shops\b|\bto the shop\b|\bthe corner shop\b|\bshop assistant\b|\bthe local shop\b|\bnewsagent\w*\b|\boff-licence\b|\bsupermarket trolley\b|\btrolley\b', 'store / cart'),
    (r'\bpractise\w*\b|\bwhilst\b|\bamongst\b|\blearnt\b|\bspelt\b|\bdreamt\b|\bburnt\b|\bspoilt\b|\bspilt\b|\bleant\b|\bsmelt\b|\btowards\b|\bafterwards\b|\bbackwards\b|\bforwards\b|\bupwards\b|\bdownwards\b|\bonwards\b', 'American spelling'),
    (r'\b(?:col|behavi|fav|hon|hum|neighb|lab|flav|rum|harb|endeav|cand|vig|od|arm|parl|sav|clam|glam|ard|ferv|rig|splend|tum|val|vap)ours?\w*\b', 'American spelling (-or)'),
    (r'\b\w+tre\b(?<!\bgenre)(?<!\bacre)(?<!\bmassacre)(?<!\bmediocre)(?<!\bogre)(?<!\bpetre)(?<!\bsartre)(?<!\bnotre)(?<!\bames)|\bcentres?\b|\bcentred\b|\btheatres?\b|\bfibres?\b|\blitres?\b|\bmetres?\b', 'American spelling (-er)'),
    (r'\b(?:defen|offen|preten|licen)ce\b|\bjudgement\w*\b|\backnowledgement\w*\b|\bageing\b|\bgrey\w*\b|\bcheques?\b|\bcosy\b|\bmould\w*\b|\bsceptic\w*\b|\bprogrammes?\b|\btyres?\b|\baluminium\b|\bjewellery\b|\bcatalogues?\b(?!\.\w)|\bplough\w*\b|\bdraught\w*\b|\bmanoeuv\w+\b|\bpaediatric\w*\b|\banaesthe\w*\b|\boestrogen\b|\bfoetus\b|\benrol\b|\benrolment\b|\bfulfil\b|\bfulfilment\b|\bskilful\w*\b|\bwilful\w*\b|\binstil\b|\bstoreys?\b|\bsmoulder\w*\b|\bmoult\b', 'American spelling'),
    (r'\b(?:travell|cancell|labell|modell|fuell|signall|levell|counsell|totall|diall|quarrell|channell|tunnell|pedall|yodell|shovell|swivell|grovell|snorkell)(?:ed|ing|er|ers|or|ors)\b', 'American spelling (-led)'),
    (r'\b(?:realis|organis|apologis|recognis|criticis|prioritis|summaris|normalis|minimis|maximis|categoris|memoris|personalis|visualis|sympathis|utilis|stabilis|generalis|finalis|socialis|specialis|characteris|authoris|familiaris|energis|harmonis|mobilis|rationalis|standardis|idealis|scrutinis|agonis|patronis|fantasis|traumatis|catastrophis|romanticis|internalis|polaris|optimis|customis|empathis|verbalis|emphasis(?=e|ed|es|ing)|stigmatis|marginalis|sensitis|desensitis|dramatis|equalis|humanis|localis|modernis|ostracis|pressuris|regularis|reorganis|revitalis|systematis|trivialis|victimis)(?:e|ed|es|ing|er|ers|ation|ations|able)\b|\banalys(?:e|ed|ing|er|ers)\b|\bparalys(?:e|ed|ing)\b', 'American spelling (-ize)'),
    (r'\b\d{1,2}(?:st|nd|rd|th)? (?:of )?(?-i:January|February|March|April|May|June|July|August|September|October|November|December)\b', 'month first (December 3)'),
    (r'\b\d{1,2}\.\d{2} ?(?:am|pm)\b|\b(?:five|ten|twenty|twenty-five|quarter) to (?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b', '9:30 PM style times'),
    (r'£|\bpence\b|\bpounds\b(?= (?:a|an|each|per|for|of|in|to|on))', 'dollars'),
    (r'(?<!\bin )(?<!\bof )\bthe (?:team|government|council|family|band|company|staff|committee|board) (?:are|were|have)\b', 'singular verb (the team is)'),
    (r'\bout of the window\b', 'out the window'), (r'\bat the minute\b', 'right now'), (r'\bproperly\b(?= (?:chuffed|good|scared|annoyed|cross))', 'really'),
    (r'\bcross\b(?= (?:with|at) (?:me|you|him|her|them|us)\b)|\bwas cross\b|\bis cross\b|\bget cross\b|\bgot cross\b', 'mad / upset'),
    (r'\bsorry\b(?= (?:\?|”\?))', 'what?'), (r'\bpardon\?', 'what?'), (r'\bgo to the toilet\b|\bthe loo\b', 'go to the bathroom'),
    (r'\bcar journey\b|\bjourney to work\b|\bjourney home\b|\bthe school journey\b', 'drive / commute / ride'),
    (r'\bmobile\b', 'phone'),
    # a holiday in the American sense (Thanksgiving, the holidays) is fine; flag the trip sense only
    (r'\b(?:go|goes|going|went|gone|book|booked|booking|take|took|taking|taken|back from|away on|off on|a week[’\']s|two weeks[’\']|beach|camping|package|skiing|ski|cheap|our summer|a summer) (?:on )?(?:a |the |our |their |his |her |my |your )?holidays?\b(?! (?:season|party|parties|dinner|meal|plans?|travel|card|cards|gathering|weekend|traditions?|time|food|lights|music|map|walk|break|shopping|rush|stress|schedule)\b)|\bholidays? (?:in|to) (?:spain|france|italy|greece|portugal|cornwall|devon|wales|scotland|florida|the (?:lakes|seaside|sun|alps|coast|beach))\b|\bholiday (?:home|cottage|let|park|camp|abroad|snaps|romance|brochure)s?\b|\bschool holidays\b|\bholidays abroad\b|\bhalf-term holiday\b', 'vacation (a holiday is a day like Thanksgiving)'),
    (r'\bpushchair\b|\bbuggy\b|\bcreche\b|\bcrèche\b|\bnursery\b(?! (?:rhyme|rhymes|school teacher))', 'stroller / daycare'),
    (r'\b(?:flu|covid|booster|baby[’\']?s?|tetanus|measles|travel) jabs?\b|\b(?:had|have|has|get|gets|got|getting|having|book|booked|need|needs|needed) (?:a |the |her |his |their |your |my |our )?(?:\w+ )?jabs?\b(?! (?:at|in)\b)|\bjabs? (?:appointment|clinic)\b', 'shots'), (r'\bsolicitors?\b|\bbarristers?\b|\bsurname\b(?! and)', 'lawyer / last name'),
    (r'\bwhilst\b|\bfortnight\b|\bcolleagues? at work\b', 'American usage'),
    # added after the December 2026 review: words the first pass missed
    (r'\bproperly\b(?<!work properly)(?<!works properly)(?<!working properly)(?<!function properly)(?<!fit properly)(?<!installed properly)', 'really / fully / well'),
    (r'\bhand-?overs?\b', 'handoff'), (r'(?<!/)\bbibs?\b(?!/)(?! (?:and|for) (?:baby|babies|eating|meals?))', 'pinnie'),
    (r'\bchopped tomatoes\b|\btinned\b|\ba tin of\b|\btins of\b', 'canned'), (r'\bcoffee stall\b|\bmarket stall\b', 'coffee cart / stand'),
    (r'(?<!eyes )(?<!eye )\b(?:is|was|are|were|it[’\']s|gets) shut\b(?= (?:on|at|for|until|till|when|by|today|tonight|all)|[.,])', 'closed'),
    (r'[“"](?:[^”"]{0,40}) (?-i:x)[”"]|\bxx+\b', 'no kiss marks'), (r'\bfamily bag\b|\bbag of fries\b', 'family-size bag of chips'),
    (r'\blook at the football\b(?! game)|\bwatch(?:ing|ed)? the football\b(?! game)|\bthe football[.,]', 'the football game'),
    (r'\bchas(?:e|ed|es|ing) (?:the|a|that|this|your|my|her|his|their) (?:late |slow |missing |overdue )?(?:repl(?:y|ies)|email|invoice|answer|form|quote)', 'follow up on'),
    (r'\b(?:come|came|comes|coming|go|went|goes|going|pop|popped|nip|nipped|turn|turned|turning|look|looked|walk|walked|run|ran|drive|drove|move|moved|pass|passed|get|got|bring|brought|show|showed|ask|asked|invite|invited|have|had) (?:\w+ )?round\b(?! (?:of|trip|number|figure|table|robin|face|eyes|the clock|-))|\band round again\b|\ball round\b|\b(?:twenty|ten|thirty|forty|five) minutes round\b|\bround the (?:park|corner|block|table|room|house|back|side|lake|world|garden|shops)\b|\bround to (?:his|her|their|my|our|your)\b', 'around / over'),
    (r'\bfell over\b(?= (?:on|in|after|within|by) the first)|\b(?:plan|cover|rota|system|schedule) fell over\b', 'fell through'),
    (r'\bflatmates?\b|\bhousemates?\b', 'roommate'), (r'\bhad a row\b|\bhaving a row\b|\ba blazing row\b|\bthe row (?:about|over)\b|(?<!\ba )(?<!\bone )(?<!\beach )(?<!\bevery )(?<!\bthe )(?<!\bany )\brow(?:ed|ing)? with\b', 'fight / argument'),
    (r'\bdo the shopping\b|\bdoing the shopping\b|\bthe big shop\b|\bweekly shop\b|\bfood shop\b', 'grocery shopping'),
    (r'\b(?:having|have|had|home for|in for|ready for|what[’\']s for|come for|came for|stay for|stayed for) (?:their |her |his |your |our )?tea\b|\bteatime\b|\btea time\b', 'dinner'), (r'\bpudding\b(?! cup)', 'dessert'),
    (r'\bhire (?:a|the) (?:car|van|bike)\b|\bcar hire\b', 'rent'), (r'\bautumn\b', 'fall'), (r'\bin a bit\b', 'in a little while'),
    (r'\b(?:a|the) lie-down\b|\bhave a lie down\b', 'lie down'), (r'\bhave a word with\b|\bhad a word with\b', 'talk to'), (r'\bspot on\b(?! (?:the|a|an|his|her|their|my|your|our|its))', 'exactly right'),
    (r'\bYear (?:[1-9]|1[0-3])\b(?= (?:student|pupil|class|teacher|kid|child|group))|\bin Year (?:[1-9]|1[0-3])\b', 'grade'),
    (r'\bjacket potato\b|\bsat ?nav\b|\bzebra crossing\b|\blay-by\b|\bskip\b(?= (?:outside|on the drive))|\bhen do\b|\bstag do\b|\bfringe\b(?= (?:in|over|cut))', 'American term'),
    (r'\bwatch(?:ing|ed)? a film\b|\bthe film\b(?= (?:night|was|is|starts|ended))|\bfilms\b(?= (?:on|at|together))', 'movie'),
    (r'\bstation\b(?= (?:announcement))', 'train-station announcement'),
    (r'\bwhat a palaver\b|\bpalaver\b|\bnatter\w*\b|\bgobsmacked\b|\bfortnight\b|\bpoppet\b|\bhols\b|\bbrekkie\b|\bsarnie\w*\b|\bbog\b|\bnaff\b', 'American word'),
    # re-audit (Dec 2026, five editors)
    (r'\blow mood\b', 'sadness'), (r'\bproper (?:shoes|meal|job|bed|coat)\b', 'real'), (r'\bspare kit\b', 'spare set'), (r'\bweek beginning\b', 'week of'),
    (r'\bunwell\b', 'sick'), (r'(?:’s|\bis|\bwas|\bwere|\bbe|\bare|\bbeen|\bfeel|\bfelt|\bvery|\boff) ill\b(?!-)', 'sick'),
    (r'\b(?:the|which|best|hard|easy|tricky|worst|middle|last) bits?\b(?! (?:of|more|less|longer|later|too|better|worse|like|tired|stressed|much|easier|harder))', 'part'),
    (r'\bquite (?:like|direct|often|mildly|happily|casually|carefully|cheerfully|different)\b|\ba quite\b|\bisn’t, quite\b', 'drop "quite"'), (r'\brather (?:more|like|the point)\b', 'a lot / drop "rather"'),
    (r'\bnaughty\b', 'bad'), (r'\bcrumble\b', 'apple crisp'), (r'\bjunctions?\b', 'intersection'), (r'\bat football\b(?! practice| games?)', 'at football practice'),
    (r'\bgetting on\b(?! (?:the|a|with|board|in|well|fine|your|my))', 'doing'), (r'\bbook(?:ing|ed)? (?:the|a) (?:dentist|vet|doctor)\b|\bbooked us\b|\btable(?:’s| is) booked\b|\ba booking\b', 'schedule / reserve'),
    (r'\bstops? the \w+(?: \w+)? (?:getting|going|coming|being)\b', 'keeps ... from'), (r'\bstraight after\b', 'right after'), (r'\bwent off at\b', 'went off on'),
    (r'\bkettle\b', 'coffee maker'), (r'\bschoolbag\b', 'backpack'), (r'\bthe restructure\b', 'restructuring'), (r'\ba (?:quiet|private) word\b', 'a private talk'),
    (r'\bfrom next (?:week|month)\b', 'starting next week'), (r'\bfall(?:en|ing)? out with\b|\bfell out with\b|\bkeep falling out\b', 'had a falling-out'),
    (r'\bhospital appointments?\b', 'doctor’s appointment'), (r'\boff school\b', 'home from school'), (r'\bcollection night\b', 'pickup night'), (r'\bto training\b|\bhow training went\b', 'practice'),
    (r'\bdo (?:my|your|our|his|her|their) bit\b', 'do our share'), (r'\bafter contact\b|\bcontact visits\b|\bdesignated teacher\b|\bschool liaison\b', 'family visits / teachers'),
    (r'\bmuch the best\b', 'by far the best'), (r'\bis a result\b', 'counts as a win'), (r'\bschool runs?\b|\bdaycare runs\b', 'drop-offs and pickups'), (r'\bslots in\b', 'fits in'),
    (r'\bstair gate\b', 'baby gate'), (r'\belectricity meter\b', 'electric meter'), (r'\bhip operation\b', 'hip surgery'), (r'\bchangeover days?\b', 'handoff day'),
    (r'\bbusiness-like\b', 'businesslike'), (r'\bbout of flu\b', 'bout of the flu'), (r'\badmin\b', 'paperwork'), (r'\bput(?:s|ting)? it right\b', 'make it right'),
    (r'\bSunday lunch\b', 'Sunday dinner'), (r'\bturn(?:s|ed|ing)? up\b(?! high| the (?:heat|volume|music|radio|sound))', 'show up'), (r'\bbit chilly\b', 'kind of chilly'),
    (r'\bcorridors?\b', 'hall'), (r'\bbetter be off\b', 'should get going'), (r'\bright first time\b', 'right the first time'), (r'\bagree topics\b', 'agree on topics'),
    (r'\bcarr(?:y|ies|ied|ying) on\b(?! (?:bag|luggage))', 'keep going'), (r'\bclever\b', 'smart'), (r'\bmore use than\b', 'more useful than'), (r'\bmoved schools\b', 'changed schools'),
    (r'\bmedical notes\b', 'doctor’s notes'), (r'\boverran\b', 'ran long'), (r'\bthe whole lot\b', 'all of it'), (r'\bfull up\b', 'full'), (r'\blate home\b', 'home late'),
    (r'\bcard machine\b', 'card reader'), (r'\buniversity students\b', 'college students'), (r'\bjigsaw\b', 'puzzle'), (r'\bin PE\b', 'gym class'), (r'\bin a team\b', 'on a team'),
    (r'\bat the moment\b(?=[.?!,”)])', 'right now'), (r'\bphon(?:ing|ed)\b', 'calling'), (r'\blovely\b', 'wonderful / great'), (r'\bwork(?:s|ed|ing)? out (?:that|why|which|whether|who|your own)\b', 'figure out'),
    (r'\bRaleigh\b', 'Schwinn'), (r'\bschool trip\b', 'field trip'), (r'\bwell done\b', 'great job'), (r'\bpeelings\b', 'peels'), (r'\bclimbing wall\b', 'climbing gym'),
    (r'\bcan’t be doing with\b|\bhaving a go at\b', 'can’t stand / yelling at'), (r'\bfrom outside\b(?! the| of| a | an | your| my| their| his| her| our| its| this| that)', 'from the outside'),
    # fill in a form (Dec 2026 final review)
    (r'\b(?:you|we|they) filled in\b(?! (?:the|a) gaps?)|\bfill (?:those|them|it|this|these) in\b(?! (?:the|a) gaps?)|\bfills (?:it|them|this) in\b|\bfill in together\b|\b(?:is|are|was|were|be) filled in\b|\bFill in (?=[A-Z][a-z])', 'fill out'),
    (r'\bon the \d{1,3}\b(?= (?:to|from|at|this|that|every|each|and)\b)', 'the 42 bus'), (r'\btea break\b', 'coffee break'),
]
# exact words that are fine where they stand (lowercase, the matched text plus a few words of context), with the reason
ALLOW = {
    'the commonest': None,
}


def _rx():
    return [(re.compile(a, re.I), b) for a, b in FLAG]


RX = _rx()


def check_text(text, where, allow=()):
    t = re.sub(r'(\w)-\n\s*(\w)', r'\1\2', text)
    t = re.sub(r'\s+', ' ', t)
    hits = []
    for rx, fix in RX:
        for m in rx.finditer(t):
            ctx = t[max(0, m.start() - 60):m.end() + 60]
            if any(a in ctx.lower() for a in allow):
                continue
            hits.append((where, m.group(0), fix, ctx))
    return hits


def pdf_pages(path):
    n = int(re.search(r'Pages:\s+(\d+)', subprocess.run(['pdfinfo', path], capture_output=True, text=True).stdout).group(1))
    txt = subprocess.run(['pdftotext', '-layout', path, '-'], capture_output=True, text=True).stdout
    return txt.split('\f')[:n]


def epub_text(path):
    z = zipfile.ZipFile(path)
    out = []
    for n in sorted(z.namelist()):
        if n.endswith(('.xhtml', '.html', '.opf', '.ncx')):
            s = z.read(n).decode('utf-8', 'replace')
            s = re.sub(r'<(script|style)\b.*?</\1>', ' ', s, flags=re.S)
            # reference lists keep the published spelling of research titles
            s = re.sub(r'<span class="pe-ref-[atv]">.*?</span>|<cite\b.*?</cite>', ' ', s, flags=re.S)
            out.append((n, re.sub(r'<[^>]+>', ' ', s)))
    return out


def allow_list():
    p = os.path.join(ROOT, 'tools', 'checks', 'british-allow.txt')
    if not os.path.exists(p):
        return []
    return [ln.split('#')[0].strip().lower() for ln in open(p, encoding='utf-8') if ln.split('#')[0].strip()]


def research_pages(pages):
    """the research notes keep published titles as printed; skip the pages that are reference lists"""
    out = []
    for i, p in enumerate(pages):
        head = p[:400]
        out.append(bool(re.search(r'RESEARCH NOTES|Research notes|THE RESEARCH|Where these ideas come from|Sources', head)) and
                   len(re.findall(r'\(\d{4}[a-z]?\)|\b(?:19|20)\d\d\b', p)) > 6)
    return out


def default_targets():
    T = []
    for f in sorted(glob.glob(os.path.join(ROOT, 'book', 'print', '*.pdf'))):
        if os.path.basename(f).startswith(('cover-', 'sample-', 'workbook.pdf')):
            continue
        T.append(f)
    T += sorted(glob.glob(os.path.join(ROOT, 'book', 'print', 'cover-*.pdf')))
    T += [f for f in sorted(glob.glob(os.path.join(ROOT, 'book', 'kids', '*.pdf'))) if not f.endswith(('-home.pdf', '-screen.pdf'))]
    T += [f for f in sorted(glob.glob(os.path.join(ROOT, 'book', 'adult', '*.pdf'))) if not f.endswith('-home.pdf')]
    T += sorted(glob.glob(os.path.join(ROOT, 'book', 'print', 'epub', '*.epub'))) + sorted(glob.glob(os.path.join(ROOT, 'book', 'kids', 'epub', '*.epub')))
    return T


def listing_texts():
    """the Amazon listing words (descriptions and keywords) of every title"""
    out = []
    try:
        import listing_copy as LC
        def walk(x, path):
            if isinstance(x, str):
                out.append(('listing ' + path, x))
            elif isinstance(x, dict):
                for k, v in x.items():
                    walk(v, path + '.' + str(k))
            elif isinstance(x, (list, tuple)):
                for i, v in enumerate(x):
                    walk(v, path + '[%d]' % i)
        for name in dir(LC):
            if name.isupper():
                walk(getattr(LC, name), name)
    except Exception as ex:   # noqa: BLE001
        out.append(('listing (not read: %s)' % ex, ''))
    return out


def main(argv):
    allow = allow_list()
    targets = argv or default_targets()
    hits = []
    for f in targets:
        name = os.path.relpath(f, ROOT)
        if f.endswith('.pdf'):
            pages = pdf_pages(f)
            refs = research_pages(pages)
            for i, p in enumerate(pages):
                if refs[i]:
                    continue
                hits += check_text(p, '%s p%d' % (name, i + 1), allow)
        elif f.endswith('.epub'):
            for n, t in epub_text(f):
                hits += check_text(t, '%s %s' % (name, n), allow)
        else:
            s = open(f, encoding='utf-8', errors='replace').read()
            s = re.sub(r'<(script|style)\b.*?</\1>', ' ', s, flags=re.S)
            s = re.sub(r'<span class="pe-ref-[atv]">.*?</span>|<cite\b.*?</cite>|<ul class="[^"]*pe-refs[^"]*">.*?</ul>', ' ', s, flags=re.S)
            hits += check_text(re.sub(r'<[^>]+>', ' ', s), name, allow)
    if not argv:
        for where, t in listing_texts():
            hits += check_text(re.sub(r'<[^>]+>', ' ', t), where, allow)
    if hits:
        print('British wording found (%d):' % len(hits))
        for where, w, fix, ctx in hits:
            print('  %s: "%s" -> %s\n      ...%s...' % (where, w, fix, ctx))
        return 1
    print('OK: no British wording in %d files%s' % (len(targets), '' if argv else ' and the Amazon listings'))
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
