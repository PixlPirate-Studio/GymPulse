"""
Beginner how-to cards for common exercises, plus private progress photos.

The cards are plain written steps (no videos, nothing downloaded), so they
work offline and never call an outside service.
"""

import os
import re

from flask import g, jsonify, request, send_file

SCHEMA = """
CREATE TABLE IF NOT EXISTS photos(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL, note TEXT DEFAULT '',
  created_at INTEGER NOT NULL
);
"""
MIGRATIONS = (("photos", "time", "TEXT DEFAULT ''"), ("photos", "weight_lb", "REAL"),
              ("photos", "label", "TEXT DEFAULT ''"))
LABELS = ("Front", "Side", "Back", "Flex", "Other")

# slug, name, category, kind, sets, reps, seconds, aliases, muscles, setup, how, mistakes, tip
G = [
    ("leg-press", "Seated Leg Press", "Lower Body", "sets", 3, "10-12", 75,
     ["leg press", "seated leg press machine", "leg press machine"], "Thighs and glutes",
     ["Sit back with your whole back flat on the pad.", "Set your feet shoulder-width apart, in the middle of the plate.",
      "Pick a light weight to start. Pin it in the stack."],
     ["Push the plate away through your heels until your legs are almost straight.",
      "Pause, then bend your knees slowly to come back. Take about 3 seconds on the way back."],
     ["Locking your knees hard at the top.", "Letting your lower back lift off the pad.", "Dropping the weight fast."],
     "If it feels easy for 12 reps, add a little weight next time."),
    ("chest-press", "Chest Press Machine", "Chest & Arms", "sets", 3, "10-12", 75,
     ["chest press", "chest press machine", "machine chest press"], "Chest, shoulders, back of arms",
     ["Adjust the seat so the handles are at mid-chest height.", "Sit tall with your back against the pad and feet flat."],
     ["Push the handles forward until your arms are nearly straight.", "Slowly bring them back until you feel a light stretch across your chest."],
     ["Shrugging your shoulders up toward your ears.", "Arching your back off the pad.", "Locking out your elbows."],
     "Breathe out as you push, in as you return."),
    ("lat-pulldown", "Lat Pulldown", "Upper Back", "sets", 3, "10-12", 75,
     ["lat pulldown machine", "pulldown", "lat pull down"], "Back and biceps",
     ["Set the thigh pad so your legs are snug under it.", "Grab the bar a little wider than your shoulders."],
     ["Lean back just slightly and pull the bar to your upper chest.", "Squeeze your shoulder blades down and together.",
      "Let the bar rise slowly until your arms are straight."],
     ["Pulling the bar behind your neck.", "Swinging your body to heave the weight.", "Using too much weight."],
     "Think of pulling with your elbows, not your hands."),
    ("seated-row", "Seated Cable Row", "Mid Back", "sets", 3, "10-12", 75,
     ["seated row", "cable row", "seated cable row", "seated row machine"], "Mid back and biceps",
     ["Find a machine with a seat that stays still, facing a stack of weight plates. You choose the weight with a pin "
      "in the stack. This is not the gliding rowing machine (that one is cardio, with no weight stack).",
      "If it has a chest pad (most Planet Fitness gyms): set the seat so the handles line up with your chest, "
      "then sit facing the pad with your chest against it.",
      "If it has foot plates and a cable instead: feet on the plates, knees slightly bent, sit up tall holding the handle."],
     ["Pull the handles toward your belly, elbows close to your sides.", "Squeeze your shoulder blades together for 1 second.", "Return slowly."],
     ["Rocking your whole body back and forth.", "Rounding your shoulders forward.", "Shrugging up."],
     "Keep your chest proud, like you are showing off a logo on your shirt."),
    ("shoulder-press", "Shoulder Press Machine", "Shoulders", "sets", 3, "10-12", 75,
     ["shoulder press", "overhead press machine", "machine shoulder press"], "Shoulders and arms",
     ["Adjust the seat so the handles start at about shoulder height.", "Sit tall with your back on the pad."],
     ["Press the handles up until your arms are almost straight.", "Lower slowly back to shoulder height."],
     ["Arching your lower back.", "Pressing too heavy and shrugging.", "Letting the weight crash down."],
     "Start light; shoulders like gentle progress."),
    ("leg-extension", "Leg Extension", "Lower Body", "sets", 3, "12-15", 60,
     ["leg extension machine"], "Front of thighs",
     ["Adjust the back so your knees line up with the machine's pivot.", "Place the pad just above your ankles."],
     ["Straighten your legs until they are nearly flat.", "Hold for 1 second, then lower slowly."],
     ["Swinging the weight up.", "Going too heavy.", "Locking your knees hard."], "Light weight, slow control."),
    ("leg-curl", "Seated Leg Curl", "Lower Body", "sets", 3, "12-15", 60,
     ["leg curl", "hamstring curl", "seated leg curl machine"], "Back of thighs",
     ["Adjust the pad so it rests just above your heels.", "Sit back with your thighs snug under the thigh pad."],
     ["Pull your heels down and back as far as comfortable.", "Pause, then let them rise slowly."],
     ["Lifting your hips off the seat.", "Rushing the way up."], "Pretend you are slowly sliding a drawer closed."),
    ("bicep-curl", "Dumbbell Bicep Curl", "Arms", "sets", 3, "10-12", 60,
     ["bicep curl", "biceps curl", "dumbbell curl", "curl"], "Front of upper arms",
     ["Stand tall holding a light dumbbell in each hand, palms facing forward.", "Keep your elbows next to your ribs."],
     ["Bend your elbows to lift the weights toward your shoulders.", "Lower slowly until your arms are straight."],
     ["Swinging your body.", "Letting your elbows drift forward.", "Using weights that are too heavy."],
     "If you have to swing, the weight is too heavy."),
    ("triceps-pushdown", "Triceps Pushdown", "Arms", "sets", 3, "10-12", 60,
     ["tricep pushdown", "triceps pushdown", "cable pushdown"], "Back of upper arms",
     ["Stand facing the cable with a straight bar or rope at chest height.", "Tuck your elbows against your sides."],
     ["Push down until your arms are straight.", "Let the handle rise until your forearms are just past parallel."],
     ["Flaring your elbows out.", "Leaning your whole body over the bar."], "Only your forearms should move."),
    ("goblet-squat", "Squat (Bodyweight or Goblet)", "Legs & Core", "sets", 3, "8-10", 75,
     ["squat", "squats", "bodyweight or assisted squats", "bodyweight squat", "assisted squats", "goblet squat"],
     "Thighs, glutes and core",
     ["Stand with feet a little wider than your hips, toes slightly out.", "Hold a support, or hold one dumbbell at your chest.",
      "Keep your chest up."],
     ["Sit your hips back and down like you are sitting in a chair.", "Go as low as is comfortable with your heels flat.", "Push through your heels to stand."],
     ["Knees caving inward.", "Heels lifting off the floor.", "Rounding your back."],
     "Holding onto a sturdy rail is perfectly fine while you learn."),
    ("lunge", "Lunge", "Legs & Core", "sets", 3, "8-10", 60,
     ["lunges", "walking lunge", "reverse lunge"], "Thighs and glutes",
     ["Stand tall with your feet together.", "Hold a wall or rail if your balance needs help."],
     ["Step one foot back and lower until both knees are bent about 90 degrees.", "Push through your front foot to stand.", "Switch legs."],
     ["Front knee drifting past your toes by a lot.", "Leaning forward.", "Taking a step that is too short."],
     "Count 8-10 on each leg."),
    ("pushup", "Push-Up", "Chest & Arms", "sets", 3, "6-10", 60,
     ["push up", "pushups", "push-ups", "incline push-up", "wall push-up"], "Chest, shoulders, arms, core",
     ["Hands on a wall, counter or bench for an easier version; on the floor for harder.",
      "Hands slightly wider than your shoulders, body in one straight line."],
     ["Bend your elbows to lower your chest toward your hands.", "Push back up until your arms are straight."],
     ["Sagging hips.", "Flaring your elbows straight out to the sides.", "Dropping only your head."],
     "The higher your hands, the easier it gets. Lower them over the weeks."),
    ("plank", "Plank", "Core", "timed", 0, "", 30,
     ["forearm plank", "plank hold"], "Core, shoulders",
     ["Rest on your forearms with elbows under your shoulders.", "Legs straight behind you, toes or knees on the floor."],
     ["Squeeze your stomach and glutes so your body is in a straight line.", "Breathe steadily and hold."],
     ["Hips sagging or piking up.", "Holding your breath."], "Start with 20 seconds. Stop when your form slips."),
    ("treadmill", "Treadmill Walk", "Cardio", "timed", 0, "", 480,
     ["treadmill warm-up", "treadmill", "treadmill walk", "treadmill warm up"], "Legs and heart",
     ["Stand on the side rails, start the belt slowly, then step on.", "Clip the safety cord to your clothes if there is one."],
     ["Walk at a brisk pace where you can still talk in full sentences.", "Swing your arms naturally and look ahead."],
     ["Holding the rails the whole time.", "Starting at a speed that is too fast."],
     "A little incline adds challenge without more speed."),
    ("elliptical", "Elliptical", "Cardio", "timed", 0, "", 720,
     ["elliptical finisher", "elliptical machine"], "Legs, arms and heart",
     ["Step on one pedal at a time and hold the handles.", "Pick a low resistance to begin."],
     ["Move in a smooth oval motion with your whole foot flat.", "Keep a steady pace where you can still talk."],
     ["Leaning heavily on the handles.", "Going so fast the motion gets jerky."],
     "Try going backward for a minute to change the muscles used."),
    ("bike", "Stationary Bike", "Cardio", "timed", 0, "", 600,
     ["bike", "exercise bike", "spin bike"], "Legs and heart",
     ["Set the seat so your knee is slightly bent at the bottom of the pedal.", "Start with easy resistance."],
     ["Pedal in smooth circles.", "Keep a pace where you can still talk."],
     ["Seat too low (knees get sore).", "Bouncing on the seat."], "If your knees hurt, raise the seat a notch."),
    ("rowing", "Rowing Machine", "Cardio", "timed", 0, "", 600,
     ["rower", "row machine", "row machine cardio", "rowing machine", "gliding rower"], "Whole body",
     ["This is the one with a seat that slides along a long rail. There are no weights to pick: you track time instead.",
      "Set the resistance with the dial or lever by the fan or flywheel. Start around 3 to 5; higher feels like rowing through mud.",
      "Strap your feet in snugly.", "Grab the handle with arms straight and knees bent."],
     ["Push with your legs first, then lean back slightly, then pull the handle to your belly.", "Return in reverse: arms, body, legs."],
     ["Pulling with your arms first.", "Hunching your back."], "Legs, body, arms. Then arms, body, legs."),
    ("db-row", "One-Arm Dumbbell Row", "Mid Back", "sets", 3, "10-12", 60,
     ["dumbbell row", "one arm row"], "Back and biceps",
     ["Put one hand and the same-side knee on a bench.", "Hold a light dumbbell in the other hand, arm hanging straight."],
     ["Pull the dumbbell toward your hip.", "Pause, then lower slowly. Finish all reps, then switch sides."],
     ["Twisting your body.", "Pulling the weight up to your chest instead of your hip."], "Keep your back flat like a tabletop."),
    ("glute-bridge", "Glute Bridge", "Legs & Core", "sets", 3, "12-15", 45,
     ["bridge", "hip bridge"], "Glutes and hamstrings",
     ["Lie on your back with knees bent and feet flat, hip-width apart."],
     ["Push through your heels to lift your hips until your body is a straight line from shoulders to knees.", "Squeeze, then lower slowly."],
     ["Arching your lower back at the top.", "Pushing up through your toes."], "Squeeze like you are holding a coin between your cheeks."),
    ("calf-raise", "Calf Raise", "Lower Body", "sets", 3, "12-15", 45,
     ["calf raises", "standing calf raise"], "Calves",
     ["Stand holding a wall or rail with feet hip-width apart."],
     ["Rise onto the balls of your feet.", "Pause for a second, then lower slowly."], ["Bouncing quickly.", "Rolling your ankles out."],
     "Slow and steady works best."),
    ("rdl", "Dumbbell Romanian Deadlift", "Lower Body", "sets", 3, "10-12", 75,
     ["deadlift", "romanian deadlift", "rdl"], "Back of thighs, glutes, lower back",
     ["Stand holding a light dumbbell in each hand in front of your thighs.", "Soft bend in your knees."],
     ["Push your hips straight back while the weights slide down your legs.", "Stop when you feel a stretch in the back of your thighs.", "Squeeze your glutes to stand tall."],
     ["Rounding your back.", "Squatting down instead of pushing the hips back."], "Keep the weights close, like you are zipping up a tight jacket."),
    ("db-bench", "Dumbbell Bench Press", "Chest & Arms", "sets", 3, "10-12", 75,
     ["dumbbell press", "bench press", "dumbbell chest press"], "Chest, shoulders, back of arms",
     ["Lie on a bench with feet flat on the floor.", "Hold the dumbbells at chest level with palms forward."],
     ["Press the weights up until your arms are straight above your chest.", "Lower slowly until your elbows are just below the bench."],
     ["Letting the weights wobble out.", "Lifting your hips off the bench."], "Ask someone to hand you the weights if they are heavy."),
    ("lateral-raise", "Lateral Raise", "Shoulders", "sets", 3, "12-15", 45,
     ["side raise", "dumbbell lateral raise"], "Sides of shoulders",
     ["Stand holding very light dumbbells at your sides."],
     ["Lift your arms out to the sides to shoulder height.", "Lower slowly."], ["Swinging the weights.", "Lifting above shoulder height."],
     "Light is right for this one."),
    ("crunch", "Crunch", "Core", "sets", 3, "12-15", 45,
     ["crunches", "sit-up"], "Stomach",
     ["Lie on your back with knees bent and feet flat.", "Cross your arms over your chest."],
     ["Curl your shoulders off the floor by squeezing your stomach.", "Lower slowly."], ["Pulling on your neck.", "Using momentum."],
     "Look at the ceiling and keep a fist-size gap under your chin."),
    ("db-shoulder-press", "Dumbbell Shoulder Press", "Shoulders", "sets", 3, "10-12", 75,
     ["dumbbell shoulder press", "db shoulder press", "seated dumbbell press", "overhead dumbbell press"], "Shoulders and back of arms",
     ["Sit on a bench with a back pad, or stand tall. Pick two light dumbbells.", "Hold them at shoulder height with palms facing forward."],
     ["Press both dumbbells straight up until your arms are almost straight.", "Pause, then lower slowly back to shoulder height. Breathe out as you press."],
     ["Arching your lower back as you press.", "Letting the dumbbells drift far in front of you.", "Using weights that are too heavy to control."],
     "If the weights wobble, go lighter. Control matters more than weight."),
    ("pec-fly", "Pec Fly Machine", "Chest & Arms", "sets", 3, "12-15", 60,
     ["chest fly", "pec deck", "butterfly machine"], "Chest",
     ["Adjust the seat so the handles are at chest height.", "Sit tall with your back on the pad."],
     ["Bring the handles together in front of you with elbows slightly bent.", "Open slowly until you feel a light stretch."],
     ["Going too heavy.", "Letting your shoulders roll forward."], "Imagine hugging a big tree."),
    ("stretch", "Cool Down & Stretch", "Recovery", "timed", 0, "", 240,
     ["cool down", "cooldown", "stretching", "cool down & stretch"], "Whole body",
     ["Slow your pace to an easy walk for a minute or two.", "Find a clear spot to stand or sit."],
     ["Hold each stretch 20-30 seconds: chest, back of thighs, front of thighs, calves.", "Breathe slowly. Stretch to a gentle pull, never pain."],
     ["Bouncing in a stretch.", "Holding your breath."], "This is the time to let your heart rate settle."),
]

# Planet Fitness equipment: more how-to cards. Same columns as G in guide.py:
# slug, name, category, kind, sets, reps, seconds, aliases, muscles, setup, how, mistakes, tip
MORE = [
    # ------------------------------------------------------------ cardio
    ("recumbent-bike", "Recumbent Bike", "Cardio", "timed", 0, "", 600,
     ["recumbent bike", "recumbent", "recumbent cycle", "seated back bike"], "Heart and legs, easy on the back",
     ["It's the bike with a big seat and a backrest, where your legs go out in front of you.",
      "Slide the seat so your knee is only slightly bent when a pedal is farthest away."],
     ["Press Quick Start, then pedal at a pace where you could still talk.",
      "Use the + and - buttons to add resistance once it feels easy."],
     ["Seat too close, so your knees come up high.", "Turning the resistance so high you have to rock your body."],
     "A great choice if your back or knees get sore on the treadmill."),
    ("stair-climber", "Stair Climber", "Cardio", "timed", 0, "", 480,
     ["stairmaster", "stair master", "stair climber", "stairs machine", "step mill", "stepmill", "stair stepper"],
     "Heart, glutes and thighs",
     ["It looks like a short moving staircase. Hold the side rails and step on.",
      "Start on the slowest level (1 to 3)."],
     ["Step with your whole foot on each stair and stand up tall.",
      "Hold the rails lightly for balance only. Speed up a level once you feel steady."],
     ["Leaning on the rails with your full weight (it makes it too easy).", "Hunching over.", "Going so fast you can't talk."],
     "Even 5 minutes counts. This machine is hard at first for everyone."),
    ("arc-trainer", "Arc Trainer", "Cardio", "timed", 0, "", 720,
     ["arc trainer", "arc machine", "cybex arc"], "Heart, glutes and thighs",
     ["It looks like an elliptical, but your feet move in a curve, like climbing.",
      "Step onto the pedals, hold the handles and press Quick Start."],
     ["Push the pedals in a smooth, steady rhythm.", "Raise the incline for more legs, or the resistance to make each stride harder."],
     ["Locking your knees.", "Leaning on the handles."], "Gentle on the knees, like the elliptical."),
    ("treadmill-jog", "Treadmill Jog", "Cardio", "timed", 0, "", 600,
     ["jog", "treadmill run", "treadmill jog", "running", "run"], "Heart, legs and calves",
     ["Clip the red safety cord to your shirt. Pulling it stops the belt.",
      "Walk 3 minutes first to warm up."],
     ["Raise the speed to an easy jog (often 4.5 to 5.5 mph to start).",
      "Try 1 minute jogging, 1 minute walking, and repeat. Add jogging time each week."],
     ["Holding the rails while jogging.", "Starting too fast.", "Long, reaching strides. Keep steps short and quick."],
     "Set the incline to 1 to feel more like running outside."),
    ("incline-walk", "Treadmill Incline Walk", "Cardio", "timed", 0, "", 900,
     ["incline walk", "hill walk", "treadmill incline", "12-3-30", "12 3 30"], "Heart, glutes and calves",
     ["Clip the safety cord to your shirt and start walking at an easy pace.",
      "Raise the incline a little at a time (start around 3 to 6)."],
     ["Walk tall at a steady pace you can keep.", "Lower the incline if your calves or lower back complain."],
     ["Holding on to the rails (let go if you can).", "Jumping straight to the steepest incline."],
     "The popular 12-3-30 workout is incline 12, speed 3, for 30 minutes. Work up to it."),
    # ------------------------------------------------------------ upper body machines
    ("rear-delt-fly", "Rear Delt Fly Machine", "Shoulders", "sets", 3, "12-15", 60,
     ["rear delt fly", "rear delt", "reverse fly", "reverse pec fly", "rear delt machine", "pec fly rear delt"],
     "Back of the shoulders and upper back",
     ["It's the same machine as the Pec Fly. Sit facing the pad, with your chest against it.",
      "Set the arms so the handles are straight out in front of you. Grab them with palms facing each other."],
     ["Keeping your arms nearly straight, open them out to your sides like a big hug in reverse.",
      "Squeeze your shoulder blades together, then return slowly."],
     ["Using too much weight and swinging.", "Shrugging up toward your ears."], "Light weight works best here."),
    ("assisted-pullup", "Assisted Pull-Up (Gravitron)", "Upper Back", "sets", 3, "6-10", 90,
     ["assisted pull up", "assisted pullup", "assisted pull-up", "gravitron", "assisted chin up", "pull up", "pull-up"],
     "Back and biceps",
     ["Pick the weight: on this machine, MORE weight makes it EASIER because it lifts you up.",
      "Step up and kneel (or stand) on the pad, then grab the handles above you."],
     ["Pull your chest up toward the handles until your chin is above them.",
      "Lower yourself slowly until your arms are straight."],
     ["Kicking or swinging.", "Dropping down fast."], "Each month, try a little less help (less weight)."),
    ("assisted-dip", "Assisted Dip", "Chest & Arms", "sets", 3, "6-10", 90,
     ["assisted dip", "dips", "dip machine", "seated dip", "triceps dip"], "Back of arms, chest and shoulders",
     ["Most gyms use the same machine as the assisted pull-up, with the lower handles. More weight = easier.",
      "Kneel on the pad and hold the side handles with straight arms."],
     ["Bend your elbows to lower your body until your upper arms are about level with the floor.",
      "Push back up until your arms are straight."],
     ["Going too deep (it strains the shoulders).", "Flaring your elbows way out."], "Keep your chest up and shoulders down."),
    ("bicep-curl-machine", "Bicep Curl Machine", "Arms", "sets", 3, "10-12", 60,
     ["bicep curl machine", "biceps curl machine", "arm curl machine", "preacher curl machine", "machine curl"], "Front of arms",
     ["Set the seat so your upper arms rest flat on the pad with your armpits near the top edge.",
      "Grab the handles with palms up."],
     ["Curl the handles up toward your shoulders.", "Lower slowly until your arms are almost straight."],
     ["Lifting your elbows off the pad.", "Letting the weight drop quickly."], "Slow on the way down does most of the work."),
    ("triceps-extension-machine", "Triceps Extension Machine", "Arms", "sets", 3, "10-12", 60,
     ["triceps extension machine", "tricep extension machine", "triceps extension", "tricep machine", "arm extension machine"],
     "Back of arms",
     ["Set the seat so your upper arms rest on the pad and your elbows line up with the machine's pivot dot.",
      "Lean your chest into the pad and grab the handles. Your hands start up by your face."],
     ["Straighten your arms by pushing the handles down and out.", "Bend back slowly until your hands are by your face again."],
     ["Lifting your elbows off the pad.", "Rocking your body to move the weight."], "Keep your shoulders relaxed."),
    ("cable-crossover", "Cable Crossover", "Chest & Arms", "sets", 3, "12-15", 60,
     ["cable crossover", "cable fly", "cable chest fly", "crossover", "cable flye"], "Chest and front of shoulders",
     ["Set both pulleys up high and clip on single handles. Pick a light weight on each side.",
      "Grab a handle in each hand, step forward, and stand with one foot in front."],
     ["With a slight bend in your elbows, bring your hands down and together in front of your hips.",
      "Slowly open your arms back out until you feel a stretch across your chest."],
     ["Bending and straightening your elbows (it turns into a press).", "Too much weight pulling you backward."],
     "Think of hugging a big tree."),
    ("lateral-raise-machine", "Lateral Raise Machine", "Shoulders", "sets", 3, "12-15", 60,
     ["lateral raise machine", "side raise machine", "delt raise machine", "shoulder raise machine"], "Sides of the shoulders",
     ["Adjust the seat so your shoulders line up with the machine's pivot points.",
      "Rest the outside of your arms against the pads."],
     ["Raise your arms out to your sides until they're level with your shoulders.", "Lower slowly."],
     ["Shrugging up.", "Using a weight so heavy you swing."], "Light weight and slow reps."),
    ("face-pull", "Cable Face Pull", "Shoulders", "sets", 3, "12-15", 60,
     ["face pull", "face pulls", "rope face pull", "cable face pull"], "Back of shoulders and upper back",
     ["Set a cable pulley at about forehead height and clip on the rope.",
      "Hold the rope ends with palms facing each other and step back until your arms are straight."],
     ["Pull the rope toward your face, pulling the ends apart beside your ears.", "Return slowly."],
     ["Leaning way back.", "Using heavy weight."], "Great for posture after sitting all day."),
    ("cable-curl", "Cable Bicep Curl", "Arms", "sets", 3, "10-12", 60,
     ["cable curl", "cable bicep curl", "cable biceps curl", "rope curl"], "Front of arms",
     ["Set a cable pulley at the bottom and clip on the straight bar or rope.",
      "Stand facing the machine, holding the bar with palms up."],
     ["Keep your elbows by your sides and curl the bar up to your chest.", "Lower slowly."],
     ["Swinging your body.", "Elbows drifting forward."], "The cable keeps tension the whole way."),
    ("db-hammer-curl", "Hammer Curl", "Arms", "sets", 3, "10-12", 60,
     ["hammer curl", "dumbbell hammer curl", "hammer curls"], "Front of arms and forearms",
     ["Hold a dumbbell in each hand with your palms facing your legs, like holding hammers."],
     ["Keep your elbows by your sides and curl the weights up to your shoulders.", "Lower slowly."],
     ["Swinging the weights.", "Turning your wrists."], "You can alternate arms if that's easier."),
    ("db-overhead-triceps", "Overhead Triceps Extension", "Arms", "sets", 3, "10-12", 60,
     ["overhead triceps extension", "overhead tricep extension", "dumbbell triceps extension", "overhead triceps"],
     "Back of arms",
     ["Sit on a bench with back support. Hold one dumbbell with both hands, cupping the top end.",
      "Press it straight up over your head."],
     ["Bend your elbows to lower the dumbbell behind your head.", "Straighten your arms to raise it back up."],
     ["Elbows flaring way out.", "Arching your lower back."], "Start light. Your shoulders need to get used to this."),
    ("db-shrug", "Dumbbell Shrug", "Upper Back", "sets", 3, "12-15", 45,
     ["shrug", "shrugs", "dumbbell shrug"], "Upper back and neck",
     ["Stand tall with a dumbbell in each hand at your sides."],
     ["Lift your shoulders straight up toward your ears.", "Hold for a second, then lower slowly."],
     ["Rolling your shoulders in circles.", "Bending your elbows."], "Straight up, straight down."),
    ("smith-bench", "Smith Machine Bench Press", "Chest & Arms", "sets", 3, "8-12", 90,
     ["smith bench", "smith machine bench", "smith machine bench press"], "Chest, shoulders, back of arms",
     ["Roll a flat bench under the bar so the bar lines up over your mid-chest.",
      "Lie down, feet flat, and grab the bar a little wider than your shoulders. Start with just the bar."],
     ["Twist the bar to unhook it. Lower it slowly to your mid-chest.",
      "Push it back up, then twist to hook it on the safety catches when you're done."],
     ["Bouncing the bar off your chest.", "Lifting your hips off the bench.", "Forgetting to set the safety stops."],
     "Set the safety stops just below your chest so you can never get stuck."),
    ("incline-db-press", "Incline Dumbbell Press", "Chest & Arms", "sets", 3, "8-12", 75,
     ["incline dumbbell press", "incline press", "incline bench press", "incline db press"], "Upper chest and shoulders",
     ["Set an adjustable bench to a low incline (about 30 degrees).",
      "Sit back with a dumbbell in each hand at your shoulders."],
     ["Press the dumbbells up until your arms are straight.", "Lower slowly back to your shoulders."],
     ["Setting the bench too steep (it becomes a shoulder press).", "Clanking the dumbbells together."],
     "Rest the dumbbells on your thighs first, then rock them up as you lie back."),
    # ------------------------------------------------------------ lower body
    ("lying-leg-curl", "Lying Leg Curl", "Lower Body", "sets", 3, "12-15", 60,
     ["lying leg curl", "prone leg curl", "laying leg curl"], "Back of thighs",
     ["Lie face down with your knees just past the end of the bench.",
      "Set the pad so it rests just above your heels. Hold the handles."],
     ["Curl your heels up toward your bottom.", "Lower slowly until your legs are almost straight."],
     ["Lifting your hips off the bench.", "Kicking the weight up fast."], "Keep your hips pressed down the whole time."),
    ("hip-abductor", "Hip Abductor (Outer Thigh)", "Lower Body", "sets", 3, "12-15", 60,
     ["hip abductor", "abductor", "outer thigh machine", "hip abduction", "abductor machine"], "Outer hips and glutes",
     ["Sit with your back against the pad and the pads against the OUTSIDE of your knees.",
      "Set the starting position so your legs are together."],
     ["Push your knees apart as far as is comfortable.", "Bring them back together slowly."],
     ["Letting the weight slam shut.", "Leaning forward."], "The abductor and adductor are often the same machine with the pads flipped."),
    ("hip-adductor", "Hip Adductor (Inner Thigh)", "Lower Body", "sets", 3, "12-15", 60,
     ["hip adductor", "adductor", "inner thigh machine", "hip adduction", "adductor machine"], "Inner thighs",
     ["Sit with your back against the pad and the pads against the INSIDE of your knees.",
      "Set the starting position to a gentle stretch, not as wide as it goes."],
     ["Squeeze your knees together.", "Open back out slowly."], ["Starting too wide.", "Letting the weight pull your legs apart fast."],
     "Move slowly. These muscles get sore easily at first."),
    ("calf-machine", "Calf Raise Machine", "Lower Body", "sets", 3, "12-15", 45,
     ["calf raise machine", "seated calf raise", "calf machine", "calf press", "standing calf raise machine"], "Calves",
     ["Put the balls of your feet on the edge of the platform with your heels hanging off.",
      "Set the pad on your thighs (seated) or shoulders (standing)."],
     ["Push up onto your toes as high as you can.", "Lower your heels slowly below the platform for a stretch."],
     ["Bouncing.", "Bending your knees to help (on the standing version)."], "Pause for a second at the top."),
    ("glute-kickback", "Glute Kickback Machine", "Lower Body", "sets", 3, "12-15", 60,
     ["glute kickback", "glute machine", "kickback machine", "glute drive", "glute kick back"], "Glutes",
     ["Rest your chest or forearms on the pad and put one foot on the footplate.",
      "Keep your other foot on the standing platform."],
     ["Push the footplate back and up by straightening your hip.", "Return slowly, then switch legs."],
     ["Arching your lower back.", "Swinging."], "Squeeze your glute at the top."),
    ("hack-squat", "Hack Squat", "Lower Body", "sets", 3, "8-12", 90,
     ["hack squat", "hack squat machine"], "Thighs and glutes",
     ["Stand on the platform with your back and shoulders against the pads.",
      "Feet shoulder-width apart, slightly in front of you. Release the safety handles."],
     ["Bend your knees and lower until your thighs are about level with the platform.",
      "Push through your heels to stand back up."],
     ["Heels lifting.", "Knees caving inward.", "Locking your knees at the top."], "Lock the safety handles back in when you finish."),
    ("smith-squat", "Smith Machine Squat", "Lower Body", "sets", 3, "8-12", 90,
     ["smith squat", "smith machine squat"], "Thighs and glutes",
     ["Set the bar at shoulder height and the safety stops just below where you'll squat to.",
      "Step under so the bar rests across your upper back. Feet slightly in front of the bar."],
     ["Twist the bar to unhook it. Sit back and down like into a chair.", "Push back up through your heels."],
     ["Feet directly under the bar.", "Rounding your back."], "Start with just the bar."),
    ("step-up", "Step-Up", "Legs & Core", "sets", 3, "10 each leg", 60,
     ["step up", "step ups", "step-up", "box step up", "step platform"], "Thighs and glutes",
     ["Use a step platform (from the 30-minute circuit area) or a low bench.", "Stand facing it."],
     ["Step up with one foot and push through that heel to stand all the way up.",
      "Step back down with the same leg. Do all reps, then switch."],
     ["Pushing off with the back foot.", "Using a step that's too high."], "Hold dumbbells once it gets easy."),
    # ------------------------------------------------------------ core
    ("ab-crunch-machine", "Ab Crunch Machine", "Core", "sets", 3, "12-15", 45,
     ["ab crunch machine", "abdominal machine", "ab machine", "abdominal crunch", "ab crunch"], "Abs",
     ["Set the seat so the handles or chest pad sit at your upper chest.", "Hold the handles and hook your feet under the rollers if there are any."],
     ["Curl your chest down toward your hips using your stomach, not your arms.", "Return slowly."],
     ["Pulling with your arms.", "Using too much weight."], "Breathe out as you crunch."),
    ("rotary-torso", "Rotary Torso", "Core", "sets", 3, "10 each side", 45,
     ["rotary torso", "torso rotation", "oblique machine", "torso twist", "rotary torso machine"], "Sides of your stomach",
     ["Pick the starting side, then sit or kneel with your chest against the pad and your knees locked in.",
      "Start light."],
     ["Turn your upper body slowly to one side using your stomach muscles.", "Return to the middle slowly. Then set it up for the other side."],
     ["Twisting fast.", "Using heavy weight (it can strain your back)."], "Small, slow, controlled turns."),
    ("back-extension", "Back Extension", "Core", "sets", 3, "10-12", 60,
     ["back extension", "hyperextension", "hyper extension", "back hyperextension", "roman chair", "back extension bench"],
     "Lower back, glutes and back of thighs",
     ["Set the pad so it sits just below your hip bones. Hook your heels under the foot pads.",
      "Cross your arms over your chest."],
     ["Bend forward at the hips, lowering your upper body.", "Raise back up until your body is in a straight line. Don't go past straight."],
     ["Arching way back at the top.", "Jerking up fast."], "Slow and smooth protects your back."),
    ("captains-chair", "Captain's Chair Knee Raise", "Core", "sets", 3, "8-12", 60,
     ["captains chair", "captain's chair", "knee raise", "leg raise", "vertical knee raise", "hanging knee raise"], "Lower abs",
     ["Step up, rest your forearms on the pads and hold the handles. Back flat against the pad.", "Let your legs hang."],
     ["Lift your knees up toward your chest.", "Lower them slowly without swinging."],
     ["Swinging your legs.", "Dropping them fast."], "Even small knee lifts work at first."),
    ("ball-crunch", "Stability Ball Crunch", "Core", "sets", 3, "12-15", 45,
     ["ball crunch", "stability ball crunch", "exercise ball crunch", "swiss ball crunch"], "Abs",
     ["Sit on an exercise ball, then walk your feet out until your lower back rests on the ball.", "Hands behind your head or across your chest."],
     ["Curl your shoulders up a few inches.", "Lower back slowly over the ball."], ["Pulling on your neck.", "Feet too close together (you'll wobble)."],
     "Spread your feet wide for balance."),
    ("dead-bug", "Dead Bug", "Core", "sets", 3, "8 each side", 45,
     ["dead bug", "deadbug", "dead bugs"], "Abs and deep core",
     ["Lie on your back on a mat. Raise your arms toward the ceiling and lift your knees above your hips, bent like a table."],
     ["Slowly lower one arm behind you and the opposite leg toward the floor.", "Bring them back and switch sides."],
     ["Lower back lifting off the floor.", "Moving fast."], "Press your lower back into the mat the whole time."),
    ("side-plank", "Side Plank", "Core", "timed", 0, "", 30,
     ["side plank", "side planks"], "Sides of your stomach",
     ["Lie on your side on a mat, propped up on your elbow, under your shoulder."],
     ["Lift your hips so your body makes a straight line.", "Hold, then switch sides."],
     ["Hips sagging.", "Holding your breath."], "Bend your bottom knee to make it easier."),
    # ------------------------------------------------------------ bands, recovery
    ("band-pull-apart", "Band Pull-Apart", "Shoulders", "sets", 3, "15", 45,
     ["band pull apart", "resistance band pull apart", "pull apart", "pull-apart"], "Upper back and back of shoulders",
     ["Hold a resistance band with both hands at shoulder width, arms straight out in front."],
     ["Pull the band apart until it touches your chest, squeezing your shoulder blades.", "Return slowly."],
     ["Shrugging.", "Bending your elbows a lot."], "A great warm-up for upper body days."),
    ("foam-roll", "Foam Rolling", "Recovery", "timed", 0, "", 300,
     ["foam roll", "foam roller", "foam rolling"], "Tight or sore muscles",
     ["Grab a foam roller from the stretching area and sit on a mat."],
     ["Lay the sore spot (like the outside of your thigh or calves) on the roller.",
      "Slowly roll back and forth for 30 to 60 seconds per spot."],
     ["Rolling directly on joints or your lower back.", "Going so hard it hurts."], "Some pressure is fine. Pain isn't."),
    ("hydromassage", "HydroMassage", "Recovery", "timed", 0, "", 600,
     ["hydromassage", "hydro massage", "massage bed", "massage chair"], "Relaxing tired muscles",
     ["Available with the Black Card membership. Check in at the front desk or the kiosk."],
     ["Lie down, pick a program and relax."], ["Using it right before a hard workout (save it for after)."],
     "A nice way to end a workout."),
]

G += MORE



def card(row, full=True):
    d = {"slug": row[0], "name": row[1], "category": row[2], "kind": row[3], "sets_total": row[4],
         "reps": row[5], "seconds": row[6], "muscles": row[8], "aliases": row[7]}
    if full:
        d.update({"setup": row[9], "how": row[10], "mistakes": row[11], "tip": row[12]})
    return d


def norm(s):
    return re.sub(r"[^a-z0-9]+", " ", (s or "").lower()).strip()


def find_by_name(name):
    n = norm(name)
    if not n:
        return None
    for row in G:
        if n == norm(row[1]) or n in [norm(a) for a in row[7]]:
            return row
    for row in G:  # looser: one name contains the other
        names = [norm(row[1])] + [norm(a) for a in row[7]]
        if any(len(x) > 4 and (x in n or n in x) for x in names):
            return row
    return None


def register(app, h):
    db, rows, one, err, body, num, text = h.db, h.rows, h.one, h.err, h.body, h.num, h.text
    login_required = h.login_required
    photo_dir = os.path.join(h.data_dir, "photos")

    # =================== exercise cards ===================
    @app.get("/api/exercise-guide")
    @login_required()
    def api_guide():
        """The whole library, or ?name=... for the card that matches an exercise."""
        name = request.args.get("name")
        if name:
            row = find_by_name(name)
            return jsonify({"card": card(row) if row else None})
        return jsonify({"cards": [card(r, full=False) for r in G]})

    @app.get("/api/exercise-guide/<slug>")
    @login_required()
    def api_guide_card(slug):
        for row in G:
            if row[0] == slug:
                return jsonify({"card": card(row)})
        return err("Not found.", 404)

    # =================== progress photos (private) ===================
    MAX_PHOTOS = 300

    @app.before_request
    def small_json_only():
        # Only photo uploads may be big; everything else stays small.
        if request.path.startswith("/api/") and request.path not in ("/api/photos", "/api/machine-photo", "/api/coach/identify") \
                and not re.match(r"^/api/recipes/\d+/photo$", request.path) \
                and (request.content_length or 0) > 1024 * 1024:
            return err("That request is too large.", 413)

    def paths(pid, uid):
        base = os.path.join(photo_dir, str(uid))
        return os.path.join(base, "%d.jpg" % pid), os.path.join(base, "%d_t.jpg" % pid)

    def photo_info(src):
        t = (src.get("time") or "").strip()
        return {"date": h.valid_date(src.get("date")), "time": t if re.match(r"^\d{2}:\d{2}$", t) else "",
                "weight_lb": num(src.get("weight_lb"), 50, 1000), "label": src.get("label") if src.get("label") in LABELS else "",
                "note": text(src.get("note"), 300)}

    @app.put("/api/photos/<int:pid>")
    @login_required()
    def api_photo_edit(pid):
        if not one("SELECT id FROM photos WHERE id=? AND user_id=?", (pid, g.user["id"])):
            return err("Not found.", 404)
        i = photo_info(body())
        db().execute("UPDATE photos SET date=?, time=?, weight_lb=?, label=?, note=? WHERE id=?",
                     (i["date"], i["time"], i["weight_lb"], i["label"], i["note"], pid))
        db().commit()
        return api_photos()

    @app.post("/api/photos")
    @login_required()
    def api_photo_upload():
        """Upload a progress photo (multipart field 'photo'). Stored privately, location data removed."""
        from PIL import Image, ImageOps
        uid = g.user["id"]
        f = request.files.get("photo")
        if not f:
            return err("Choose a photo first.")
        if one("SELECT COUNT(*) AS c FROM photos WHERE user_id=?", (uid,))["c"] >= MAX_PHOTOS:
            return err("You have reached the photo limit. Delete a few old ones first.")
        try:
            img = Image.open(f.stream)
            img.verify()
            f.stream.seek(0)
            img = Image.open(f.stream)
            img = ImageOps.exif_transpose(img).convert("RGB")
        except Exception:
            return err("That file does not look like a photo.")
        info = photo_info(request.form)
        pid = db().execute("INSERT INTO photos(user_id,date,time,weight_lb,label,note,created_at) VALUES(?,?,?,?,?,?,?)",
                           (uid, info["date"], info["time"], info["weight_lb"], info["label"], info["note"], h.now())).lastrowid
        full_p, thumb_p = paths(pid, uid)
        os.makedirs(os.path.dirname(full_p), exist_ok=True)
        big = img.copy()
        big.thumbnail((1280, 1280))
        big.save(full_p, "JPEG", quality=85)       # re-saving drops EXIF/GPS data
        small = img.copy()
        small.thumbnail((320, 320))
        small.save(thumb_p, "JPEG", quality=80)
        db().commit()
        return jsonify({"ok": True, "id": pid})

    @app.get("/api/photos")
    @login_required()
    def api_photos():
        return jsonify({"photos": rows("SELECT id, date, time, weight_lb, label, note FROM photos WHERE user_id=? "
                                       "ORDER BY date DESC, time DESC, id DESC",
                                       (g.user["id"],))})

    @app.get("/api/photos/<int:pid>/image")
    @login_required()
    def api_photo_image(pid):
        """Only the owner can see a photo. Admins cannot, and friends cannot."""
        p = one("SELECT * FROM photos WHERE id=? AND user_id=?", (pid, g.user["id"]))
        if not p:
            return err("Not found.", 404)
        full_p, thumb_p = paths(pid, g.user["id"])
        path = thumb_p if request.args.get("size") == "thumb" else full_p
        if not os.path.exists(path):
            return err("Not found.", 404)
        resp = send_file(path, mimetype="image/jpeg")
        resp.headers["Cache-Control"] = "private, max-age=86400"
        return resp

    @app.delete("/api/photos/<int:pid>")
    @login_required()
    def api_photo_delete(pid):
        p = one("SELECT id FROM photos WHERE id=? AND user_id=?", (pid, g.user["id"]))
        if p:
            for path in paths(pid, g.user["id"]):
                if os.path.exists(path):
                    os.unlink(path)
            db().execute("DELETE FROM photos WHERE id=?", (pid,))
            db().commit()
        return api_photos()

    h.features.extend(["exercise_guide", "photos"])
