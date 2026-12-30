import Phaser from "phaser";
import { playSound } from "../../sound/sound";

type PlayerPose =
    | "idle"
    | "walk"
    | "jump"
    | "slash"
    | "idle-empty"
    | "walk-empty";

const PLAYER_SPEED = 220;
const JUMP_VELOCITY = 640;
// Taille (px) de la boîte de collision du joueur, collée aux pieds.
const BODY_WIDTH = 30;
const BODY_HEIGHT = 88;
// Durée (ms) pendant laquelle la pose d'attaque reste affichée.
const ATTACK_DURATION_MS = 250;
// Lancer du bâton : vitesse (px/s) et portée (px).
const THROW_SPEED = 620;
const THROW_RANGE = 560;
// Distance (px) entre le bas de la carte et la limite de chute : sous cette
// limite, le joueur est dans un trou et réapparaît au point de départ.
const FALL_MARGIN = 40;
// Durées (ms) et couleur du fondu de l'écran lors d'une réapparition.
const RESPAWN_FADE_OUT_MS = 180;
const RESPAWN_FADE_IN_MS = 240;
const FADE_COLOR = [15, 23, 42] as const;
// Parallaxe du fond : 0 = fixe à l'écran, 1 = suit le décor.
const BACKGROUND_PARALLAX = 0.25;
// Boss Amnésie : échelle du sprite et vitesse (px/s) quand il sort par la droite.
const BOSS_SCALE = 1.1;
const BOSS_EXIT_SPEED = 55;
// Durée (ms) entre deux éclairs blancs du boss pendant sa fuite (blessé).
const BOSS_BLINK_INTERVAL_MS = 110;
// Taille (px de l'image, avant échelle) de la boîte de collision du boss.
const BOSS_BODY_WIDTH = 110;
const BOSS_BODY_HEIGHT = 150;
const BOSS_TEXTURE_WIDTH = 248;
const BOSS_TEXTURE_HEIGHT = 350;
// Nombre de niveaux disponibles (cartes level-01, level-02, ...).
const LEVEL_COUNT = 2;
// Pause (ms) entre la fin du niveau et le départ du joueur vers le niveau suivant.
const LEVEL_END_DELAY_MS = 1000;
// Durée (ms) entre deux lettres de la bulle de pensée (effet machine à écrire).
const THOUGHT_TYPE_INTERVAL_MS = 35;

// Chaque pose a sa propre image (taille différente). L'origine (originX, originY)
// place le centre du personnage sur la position du joueur, et originY place les
// pieds au même endroit quand la pose change. Le décalage de la boîte de
// collision (30x88) se déduit de originX et de la largeur du cadre.
const PLAYER_POSES: Record<
    PlayerPose,
    {
        texture: string;
        frame: string;
        frameWidth: number;
        originX: number;
        originY: number;
        offsetY: number;
    }
> = {
    // Image 81x104 (personnage + canne), personnage centré vers x = 31.6.
    idle: {
        texture: "player-idle",
        frame: "idle",
        frameWidth: 81,
        originX: 0.39,
        originY: 1,
        offsetY: 16,
    },
    // La marche utilise la planche "player-walk" (animation), texture et cadre ignorés.
    // Cadre 89x106, personnage centré vers x = 34.7.
    walk: {
        texture: "player-walk",
        frame: "",
        frameWidth: 89,
        originX: 0.39,
        originY: 1,
        offsetY: 18,
    },
    // Image de saut 139x115 : les pieds sont 2 px au-dessus du bas du cadre.
    jump: {
        texture: "player-jump",
        frame: "jump",
        frameWidth: 139,
        originX: 39 / 139,
        originY: 114 / 115,
        offsetY: 26,
    },
    // Image d'attaque 174x106 : le personnage est à gauche, l'arc de slash à droite.
    slash: {
        texture: "player-slash",
        frame: "slash",
        frameWidth: 174,
        originX: 40.5 / 174,
        originY: 1,
        offsetY: 18,
    },
    // Sans canne (bâton en vol) : image 64x102, le personnage remplit le cadre.
    "idle-empty": {
        texture: "player-idle-empty",
        frame: "idle",
        frameWidth: 64,
        originX: 30 / 64,
        originY: 1,
        offsetY: 14,
    },
    // Marche sans canne : planche "player-walk-empty", cadre 72x104, personnage
    // centré vers x = 34.
    "walk-empty": {
        texture: "player-walk-empty",
        frame: "",
        frameWidth: 72,
        originX: 34 / 72,
        originY: 1,
        offsetY: 16,
    },
};

// Arbres neurones du décor (dossier sprites/worldOne/neuron_trees).
const TREE_SPRITES = [
    "neuron_tree_one",
    "neuron_tree_two",
    "neuron_tree_three",
    "neuron_tree_four",
    "green_neuron_tree_one",
    "green_neuron_tree_two",
] as const;

const PLATFORM_SPRITES = [
    "floor_one",
    "floor_two",
    "floor_three",
    "floating_one",
    "floating_two",
    "floating_three",
] as const;

// Ligne (en pixels de l'image) où commence la surface pleine de chaque plateforme.
// Le haut des images contient des touffes d'herbe transparentes : le corps physique
// doit commencer sous ces touffes pour que les pieds touchent l'herbe.
const SURFACE_INSET: Record<(typeof PLATFORM_SPRITES)[number], number> = {
    floor_one: 12,
    floor_two: 8,
    floor_three: 8,
    floating_one: 4,
    floating_two: 4,
    floating_three: 4,
};

/**
 * Scène du niveau 1 (plateformes).
 * La structure du niveau vient de la carte Tiled public/maps/level-01.json :
 * la couche "platforms" contient des rectangles avec une propriété "texture"
 * qui nomme le sprite à afficher, la couche "decor" contient les arbres neurones
 * (rectangle = zone de l'image, posée sur son bas) et la couche "objects"
 * contient le point "spawn" (départ) et le point "end" (fin du niveau).
 */
export default class LevelScene extends Phaser.Scene {
    private player!: Phaser.Physics.Arcade.Sprite;
    private background!: Phaser.GameObjects.TileSprite;
    private platforms!: Phaser.Physics.Arcade.StaticGroup;
    private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
    private keys!: Record<
        "Z" | "Q" | "D" | "W" | "A" | "SPACE" | "J" | "K",
        Phaser.Input.Keyboard.Key
    >;
    private projectiles!: Phaser.Physics.Arcade.Group;
    private thoughtBubble?: Phaser.GameObjects.Container;
    private thoughtBubbleFading = false;
    private thoughtBubbleText?: Phaser.GameObjects.Text;
    private thoughtBubbleFullText = "";
    private thoughtBubbleChars = 0;
    private thoughtBubbleCharTimer = 0;
    private pose: PlayerPose | null = null;
    private poseFlipped = false;
    private spawnPoint = { x: 80, y: 830 };
    private endPoint = { x: 2512, y: 844 };
    private level = 1;
    private hasBoss = false;
    private levelComplete = false;
    private controlLocked = false;
    private leaving = false;
    private transitioning = false;
    private endText!: Phaser.GameObjects.Text;
    private itemPos = { x: 2352, y: 612 };
    private itemPic?: Phaser.GameObjects.Image;
    private itemTaken = false;
    private boss?: Phaser.Physics.Arcade.Sprite;
    private bossExiting = false;
    private bossBlinkTimer = 0;
    private worldWidth = 0;
    private fallLimit = 920;
    private respawning = false;
    private attacking = false;
    private attackTimer = 0;

    constructor() {
        super("Level");
    }

    init(data: { level?: number }) {
        this.level = data.level ?? 1;
        // Remise à zéro de l'état (la scène est réutilisée d'un niveau à l'autre).
        this.hasBoss = false;
        this.levelComplete = false;
        this.controlLocked = false;
        this.leaving = false;
        this.transitioning = false;
        this.itemTaken = false;
        this.itemPic = undefined;
        this.thoughtBubble = undefined;
        this.thoughtBubbleFading = false;
        this.thoughtBubbleText = undefined;
        this.thoughtBubbleFullText = "";
        this.thoughtBubbleChars = 0;
        this.thoughtBubbleCharTimer = 0;
        this.boss = undefined;
        this.bossExiting = false;
        this.respawning = false;
        this.attacking = false;
        this.pose = null;
        this.poseFlipped = false;
    }

    preload() {
        for (let i = 1; i <= LEVEL_COUNT; i++) {
            const key = `level-0${i}`;
            this.load.tilemapTiledJSON(key, `maps/${key}.json`);
        }
        // Fond étoilé : image 1440x680, répétée pour remplir l'écran.
        this.load.image("background", "sprites/background.png");
        // Planche de marche avec canne : 5 images de 89x106 côte à côte (445x106).
        this.load.spritesheet(
            "player-walk",
            "sprites/mouvements/player_mouvement_with_weapon.png",
            {
                frameWidth: 89,
                frameHeight: 106,
            },
        );
        // Planche de marche sans canne : 5 images de 72x104 côte à côte (360x104).
        this.load.spritesheet(
            "player-walk-empty",
            "sprites/mouvements/player_mouvement_no_weapon.png",
            {
                frameWidth: 72,
                frameHeight: 104,
            },
        );
        // Pose à l'arrêt sans canne : image 64x102.
        this.load.image("player-idle-empty", "sprites/player/player.png");
        // Pose à l'arrêt : image 224x152, le personnage occupe la zone 48,24 - 81x104.
        this.load.image("player-idle", "sprites/player/player_with_weapon.png");
        // Pose de saut : image 224x152, le dessin occupe la zone 43,12 - 139x115.
        this.load.image("player-jump", "sprites/player/player_jump.png");
        // Attaque à la canne : image 224x152, le dessin occupe la zone 43,21 - 174x106.
        this.load.image(
            "player-slash",
            "sprites/player/attacks/slash_attack.png",
        );
        // Bâton lancé : image 224x152, le dessin occupe la zone 135,28 - 74x67.
        this.load.image("weapon", "sprites/weapon.png");
        // Lunettes (objet à récupérer dans le monde 1) : image 128x64.
        this.load.image("glasses", "sprites/worldOne/glasses_collectible.png");
        // Boss Amnésie : image 248x350.
        this.load.image("amnesia-boss", "sprites/mobs/amnesia_boss.png");

        // Arbres neurones : décor derrière les plateformes.
        TREE_SPRITES.forEach((name) => {
            this.load.image(name, `sprites/worldOne/neuron_trees/${name}.png`);
        });

        const base = "sprites/worldOne/platforms/";
        this.load.image("floor_one", `${base}floor_one.png`);
        this.load.image("floor_two", `${base}floor_two.png`);
        this.load.image("floor_three", `${base}floor_three.png`);
        this.load.image("floating_one", `${base}floatings/floating_one.png`);
        this.load.image("floating_two", `${base}floatings/floating_two.png`);
        this.load.image(
            "floating_three",
            `${base}floatings/floating_three.png`,
        );
    }

    create() {
        // Prévient l'interface (React) du niveau en cours.
        window.dispatchEvent(
            new CustomEvent("level-changed", { detail: this.level }),
        );

        const map = this.make.tilemap({ key: `level-0${this.level}` });
        const width = map.widthInPixels;
        const height = map.heightInPixels;
        this.worldWidth = width;

        this.physics.world.setBounds(0, 0, width, height);
        this.cameras.main.setBounds(0, 0, width, height);

        // Fond étoilé : image répétée sur toute la vue, derrière les plateformes.
        // Il reste fixe à l'écran (scrollFactor 0) et glisse lentement (parallaxe).
        this.background = this.add
            .tileSprite(
                0,
                0,
                this.cameras.main.width,
                this.cameras.main.height,
                "background",
            )
            .setOrigin(0)
            .setScrollFactor(0)
            .setDepth(-10);
        this.scale.on(Phaser.Scale.Events.RESIZE, this.handleResize, this);
        this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
            this.scale.off(Phaser.Scale.Events.RESIZE, this.handleResize, this);
        });

        // Arbres neurones (couche "decor") : images sans physique, derrière les
        // plateformes. Le bas de l'image est posé au bas du rectangle Tiled.
        const decor = map.getObjectLayer("decor");
        decor?.objects.forEach((obj) => {
            const texture = obj.properties?.find(
                (p: { name: string; value: unknown }) => p.name === "texture",
            )?.value as string | undefined;
            if (
                !texture ||
                !(TREE_SPRITES as readonly string[]).includes(texture)
            )
                return;
            if (
                obj.x === undefined ||
                obj.y === undefined ||
                obj.width === undefined ||
                obj.height === undefined
            ) {
                return;
            }
            this.add
                .image(obj.x + obj.width / 2, obj.y + obj.height, texture)
                .setOrigin(0.5, 1)
                .setDepth(-5);
        });

        // Plateformes solides créées à partir de la couche d'objets Tiled.
        this.platforms = this.physics.add.staticGroup();
        const layer = map.getObjectLayer("platforms");
        layer?.objects.forEach((obj) => {
            const texture = obj.properties?.find(
                (p: { name: string; value: unknown }) => p.name === "texture",
            )?.value as string | undefined;
            if (
                !texture ||
                !(PLATFORM_SPRITES as readonly string[]).includes(texture)
            )
                return;
            if (
                obj.x === undefined ||
                obj.y === undefined ||
                obj.width === undefined ||
                obj.height === undefined
            ) {
                return;
            }

            const platform = this.platforms.create(
                obj.x + obj.width / 2,
                obj.y + obj.height / 2,
                texture,
            ) as Phaser.Physics.Arcade.Image;
            platform.setDisplaySize(obj.width, obj.height);
            platform.refreshBody();

            // Le corps physique commence à la surface pleine, pas au haut des touffes d'herbe.
            const inset =
                SURFACE_INSET[texture as keyof typeof SURFACE_INSET] ?? 0;
            const insetScaled = inset * (obj.height / platform.height);
            const body = platform.body as Phaser.Physics.Arcade.StaticBody;
            body.setSize(obj.width, obj.height - insetScaled, false);
            body.setOffset(0, insetScaled);
        });

        const spawn = map.findObject("objects", (obj) => obj.name === "spawn");
        this.spawnPoint = {
            x: spawn && spawn.x !== undefined ? spawn.x : 120,
            y: spawn && spawn.y !== undefined ? spawn.y : 740,
        };
        this.fallLimit = height - FALL_MARGIN;

        const end = map.findObject("objects", (obj) => obj.name === "end");
        this.endPoint = {
            x: end && end.x !== undefined ? end.x : width - 48,
            y: end && end.y !== undefined ? end.y : height - 116,
        };
        this.createEndText();

        const item = map.findObject("objects", (obj) => obj.name === "id");
        if (item && item.x !== undefined && item.y !== undefined) {
            this.createItem(item.x, item.y);
        }

        const boss = map.findObject("objects", (obj) => obj.name === "boss");
        if (boss && boss.x !== undefined && boss.y !== undefined) {
            this.hasBoss = true;
            this.createBoss(boss.x, boss.y);
        }

        this.textures.get("player-idle").add("idle", 0, 48, 24, 81, 104);
        this.textures.get("player-jump").add("jump", 0, 43, 12, 139, 115);
        this.textures.get("player-slash").add("slash", 0, 43, 21, 174, 106);
        this.textures.get("weapon").add("throw", 0, 135, 28, 74, 67);
        this.textures.get("player-idle-empty").add("idle", 0, 0, 0, 64, 102);

        this.anims.create({
            key: "player-walk",
            frames: this.anims.generateFrameNumbers("player-walk", {
                start: 0,
                end: 4,
            }),
            frameRate: 8,
            repeat: -1,
        });
        this.anims.create({
            key: "player-walk-empty",
            frames: this.anims.generateFrameNumbers("player-walk-empty", {
                start: 0,
                end: 4,
            }),
            frameRate: 8,
            repeat: -1,
        });

        this.player = this.physics.add.sprite(
            this.spawnPoint.x,
            this.spawnPoint.y,
            "player-idle",
            "idle",
        );
        this.player.setCollideWorldBounds(true);
        this.setPlayerPose("idle");

        this.physics.add.collider(this.player, this.platforms);

        // Bâtons lancés (touche K) : pas de gravité, détruits au contact d'une plateforme.
        this.projectiles = this.physics.add.group({ allowGravity: false });
        this.physics.add.collider(
            this.projectiles,
            this.platforms,
            (projectile) => {
                (projectile as Phaser.Physics.Arcade.Image).destroy();
            },
        );

        // Bulle de pensée au début du niveau 1.
        if (this.level === 1) {
            this.createThoughtBubble();
        }

        this.cameras.main.startFollow(this.player, true, 0.1, 0.1);
        this.cameras.main.setDeadzone(200, 150);

        const keyboard = this.input.keyboard!;
        this.cursors = keyboard.createCursorKeys();
        // AZERTY (ZQSD) et QWERTY (WASD), Espace pour sauter, J pour attaquer, K pour lancer.
        this.keys = keyboard.addKeys("Z,Q,D,W,A,SPACE,J,K") as typeof this.keys;
    }

    update(_time: number, delta: number) {
        // Parallaxe : le fond glisse moins vite que le décor.
        const camera = this.cameras.main;
        this.background.tilePositionX = camera.scrollX * BACKGROUND_PARALLAX;
        this.background.tilePositionY = camera.scrollY * BACKGROUND_PARALLAX;

        const body = this.player.body as Phaser.Physics.Arcade.Body;

        // Pendant la réapparition (fondu au noir), le joueur ne répond pas.
        if (this.respawning) return;

        // Écran d'accueil : le joueur ne répond pas tant que "Jouer" n'est pas cliqué.
        if (!this.registry.get("started")) {
            body.setVelocityX(0);
            this.setPlayerPose("idle");
            return;
        }

        // Bulle de pensée : le texte s'écrit lettre par lettre, la bulle suit le joueur
        // puis s'efface quand il s'éloigne.
        if (this.thoughtBubble) {
            this.thoughtBubble.setPosition(this.player.x, this.player.y);
            if (
                this.thoughtBubbleText &&
                this.thoughtBubbleChars < this.thoughtBubbleFullText.length
            ) {
                this.thoughtBubbleCharTimer += delta;
                while (
                    this.thoughtBubbleCharTimer >= THOUGHT_TYPE_INTERVAL_MS &&
                    this.thoughtBubbleChars < this.thoughtBubbleFullText.length
                ) {
                    this.thoughtBubbleCharTimer -= THOUGHT_TYPE_INTERVAL_MS;
                    this.thoughtBubbleChars += 1;
                }
                this.thoughtBubbleText.setText(
                    this.thoughtBubbleFullText.slice(
                        0,
                        this.thoughtBubbleChars,
                    ),
                );
            }
            if (
                !this.thoughtBubbleFading &&
                (this.player.x > this.spawnPoint.x + 320 || this.controlLocked)
            ) {
                this.thoughtBubbleFading = true;
                const bubble = this.thoughtBubble;
                this.tweens.add({
                    targets: bubble,
                    alpha: 0,
                    duration: 300,
                    onComplete: () => {
                        bubble.destroy();
                        this.thoughtBubble = undefined;
                    },
                });
            }
        }

        // Boss Amnésie : après la récupération de l'ID, il sort lentement par la droite.
        // Mis à jour avant le joueur : il continue même quand le joueur est bloqué.
        if (this.boss && this.boss.active) {
            if (this.itemTaken && !this.bossExiting) {
                this.bossExiting = true;
                // Sans gravité, il glisse vers la droite sans tomber au bord du niveau.
                const bossBody = this.boss.body as Phaser.Physics.Arcade.Body;
                bossBody.setAllowGravity(false);
                bossBody.setVelocity(BOSS_EXIT_SPEED, 0);
                this.bossBlinkTimer = 0;
            }
            // Pendant sa fuite, il clignote en blanc comme s'il prenait des dégâts.
            if (this.bossExiting) {
                this.bossBlinkTimer += delta;
                if (
                    Math.floor(this.bossBlinkTimer / BOSS_BLINK_INTERVAL_MS) %
                        2 ===
                    1
                ) {
                    this.boss.setTintFill(0xffffff);
                } else {
                    this.boss.clearTint();
                }
            }
            if (this.bossExiting && this.boss.x > this.worldWidth + 120) {
                this.boss.destroy();
                this.boss = undefined;
                // Le boss est sorti de l'écran : le niveau est terminé.
                this.completeLevel();
            }
        }

        // Niveau terminé : le joueur marche vers la droite, hors de l'écran, jusqu'au
        // niveau suivant. Pendant cette phase, il ne réapparaît pas s'il tombe.
        if (this.leaving) {
            body.setVelocityX(PLAYER_SPEED);
            this.player.setFlipX(false);
            this.setPlayerPose(this.isWeaponAway() ? "walk-empty" : "walk");
            if (this.player.x > this.worldWidth + 80) {
                this.startNextLevel();
            }
            return;
        }

        // Chute dans un trou : retour au point de départ.
        if (this.player.y > this.fallLimit) {
            this.respawn();
            return;
        }

        // Niveau terminé : le joueur ne répond plus en attendant le départ.
        if (this.controlLocked) {
            body.setVelocityX(0);
            this.setPlayerPose(this.isWeaponAway() ? "idle-empty" : "idle");
            return;
        }

        const left =
            this.cursors.left.isDown ||
            this.keys.Q.isDown ||
            this.keys.A.isDown;
        const right = this.cursors.right.isDown || this.keys.D.isDown;
        body.setVelocityX(
            (right ? 1 : 0) * PLAYER_SPEED - (left ? 1 : 0) * PLAYER_SPEED,
        );
        const moving = left !== right;
        if (moving) {
            this.player.setFlipX(left);
        }

        const jump =
            this.cursors.up.isDown ||
            this.keys.Z.isDown ||
            this.keys.W.isDown ||
            this.keys.SPACE.isDown;
        const onGround = body.blocked.down || body.touching.down;

        // Carte d'identité : récupérée quand le joueur la touche.
        if (
            !this.itemTaken &&
            this.itemPic &&
            Phaser.Math.Distance.Between(
                this.player.x,
                this.player.y - 44,
                this.itemPos.x,
                this.itemPos.y,
            ) < 46
        ) {
            this.itemTaken = true;
            // Le joueur ne bouge plus jusqu'au niveau suivant.
            this.controlLocked = true;
            this.itemPic.destroy();
            this.showToast("Lunettes trouvées !");
            // Cinématique des lunettes : la scène se met en pause, l'interface
            // (React) joue la vidéo puis relance la scène.
            this.scene.pause();
            window.dispatchEvent(new CustomEvent("glasses-cutscene"));
        }

        // Niveau sans boss : le joueur atteint la fin du niveau (point "end").
        if (
            !this.hasBoss &&
            !this.levelComplete &&
            onGround &&
            Math.abs(this.player.x - this.endPoint.x) < 24 &&
            this.player.y >= this.endPoint.y - 8
        ) {
            this.completeLevel();
        }

        if (jump && onGround) {
            body.setVelocityY(-JUMP_VELOCITY);
            playSound("jump");
        }

        // Attaque à la canne : un appui sur J lance une attaque courte.
        // Sans canne (bâton en vol), l'attaque n'est pas possible.
        if (
            Phaser.Input.Keyboard.JustDown(this.keys.J) &&
            !this.attacking &&
            !this.isWeaponAway()
        ) {
            this.attacking = true;
            this.attackTimer = ATTACK_DURATION_MS;
        }
        if (this.attacking) {
            this.attackTimer -= delta;
            if (this.attackTimer <= 0) {
                this.attacking = false;
            }
        }

        // Lancer du bâton : un appui sur K lance le bâton devant le joueur.
        // Un seul bâton peut être en vol à la fois.
        if (
            Phaser.Input.Keyboard.JustDown(this.keys.K) &&
            !this.isWeaponAway()
        ) {
            this.throwWeapon();
        }

        // Sans canne (bâton en vol), le joueur utilise les images sans canne.
        const nextPose: PlayerPose = this.isWeaponAway()
            ? onGround && moving
                ? "walk-empty"
                : "idle-empty"
            : this.attacking
              ? "slash"
              : !onGround
                ? "jump"
                : moving
                  ? "walk"
                  : "idle";
        this.setPlayerPose(nextPose);
    }

    /** Bulle de pensée du début du niveau 1 : boîte crème et petits carrés vers le joueur.
     *  Le conteneur est placé sur le joueur (position du joueur = origine). */
    private createThoughtBubble() {
        const x = 90;
        const y = -300;
        const w = 480;
        const h = 124;
        const bubble = this.add
            .container(this.player.x, this.player.y)
            .setDepth(5);
        const g = this.add.graphics();
        // Cadre sombre puis fond crème.
        g.fillStyle(0x15132b, 1);
        g.fillRect(x - 4, y - 4, w + 8, h + 8);
        g.fillStyle(0xf5f0e1, 1);
        g.fillRect(x, y, w, h);
        // Petits carrés de pensée crème qui descendent vers le joueur.
        g.fillStyle(0x15132b, 1);
        g.fillRect(x + 18, y + h + 24, 24, 24);
        g.fillRect(x - 10, y + h + 56, 16, 16);
        g.fillRect(x - 32, y + h + 80, 10, 10);
        g.fillStyle(0xf5f0e1, 1);
        g.fillRect(x + 21, y + h + 27, 18, 18);
        g.fillRect(x - 7, y + h + 59, 10, 10);
        g.fillRect(x - 30, y + h + 82, 6, 6);
        bubble.add(g);

        const text = this.add.text(x + 28, y + 24, "", {
            fontFamily: "monospace",
            fontSize: "26px",
            fontStyle: "bold",
            color: "#15132b",
            lineSpacing: 14,
        });
        bubble.add(text);
        this.thoughtBubble = bubble;
        this.thoughtBubbleFading = false;
        this.thoughtBubbleText = text;
        this.thoughtBubbleFullText =
            "Où suis-je ?\nQu'est-ce que je fais ici ?";
        this.thoughtBubbleChars = 0;
        this.thoughtBubbleCharTimer = 0;
    }

    /** Message de victoire affiché quand le joueur atteint la fin du niveau (point "end"). */
    private createEndText() {
        this.endText = this.add
            .text(0, 0, "Niveau terminé !", {
                fontFamily: "sans-serif",
                fontSize: "48px",
                fontStyle: "bold",
                color: "#f8fafc",
                stroke: "#0f172a",
                strokeThickness: 8,
            })
            .setOrigin(0.5)
            .setScrollFactor(0)
            .setDepth(10)
            .setVisible(false);
    }

    /** Lunettes à récupérer (point "id" de la carte), posées sur la plateforme haute. */
    private createItem(x: number, y: number) {
        this.itemPos = { x, y };
        this.itemPic = this.add.image(x, y, "glasses").setScale(0.5).setDepth(2);
        this.tweens.add({
            targets: this.itemPic,
            y: y - 6,
            duration: 900,
            yoyo: true,
            repeat: -1,
            ease: "Sine.easeInOut",
        });
    }

    /** Boss Amnésie (point "boss" de la carte) : immobile dans le coin de la fin du niveau. */
    private createBoss(x: number, y: number) {
        const boss = this.physics.add
            .sprite(x, y, "amnesia-boss")
            .setOrigin(0.5, 1);
        boss.setScale(BOSS_SCALE);
        boss.setDepth(-2);
        const body = boss.body as Phaser.Physics.Arcade.Body;
        body.setSize(BOSS_BODY_WIDTH, BOSS_BODY_HEIGHT);
        body.setOffset(
            (BOSS_TEXTURE_WIDTH - BOSS_BODY_WIDTH) / 2,
            BOSS_TEXTURE_HEIGHT - BOSS_BODY_HEIGHT,
        );
        this.physics.add.collider(boss, this.platforms);
        this.boss = boss;
    }

    /** Petit message affiché en haut de l'écran pendant un court instant. */
    private showToast(message: string) {
        const toast = this.add
            .text(this.scale.width / 2, 80, message, {
                fontFamily: "sans-serif",
                fontSize: "32px",
                fontStyle: "bold",
                color: "#fde68a",
                stroke: "#0f172a",
                strokeThickness: 6,
            })
            .setOrigin(0.5)
            .setScrollFactor(0)
            .setDepth(10);
        this.time.delayedCall(1800, () => toast.destroy());
    }

    /** Fin du niveau : message de victoire, puis le joueur part vers le niveau suivant. */
    private completeLevel() {
        if (this.levelComplete) return;
        this.levelComplete = true;
        this.controlLocked = true;
        this.projectiles.clear(true, true);
        this.endText.setPosition(this.scale.width / 2, 120).setVisible(true);
        if (this.level >= LEVEL_COUNT) return;
        this.time.delayedCall(LEVEL_END_DELAY_MS, () => {
            this.leaving = true;
            this.player.setCollideWorldBounds(false);
        });
    }

    /** Fondu au noir puis chargement du niveau suivant. */
    private startNextLevel() {
        if (this.transitioning) return;
        this.transitioning = true;
        const camera = this.cameras.main;
        camera.fadeOut(RESPAWN_FADE_OUT_MS, ...FADE_COLOR);
        camera.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
            if (this.level < LEVEL_COUNT) {
                this.scene.start("Level", { level: this.level + 1 });
            }
        });
    }

    /** Vrai quand un bâton lancé est encore en vol : le joueur n'a plus sa canne. */
    private isWeaponAway() {
        return this.projectiles.countActive(true) > 0;
    }

    /** Le fond prend la taille de l'écran quand la fenêtre change de taille. */
    private handleResize(gameSize: Phaser.Structs.Size) {
        this.background.setSize(gameSize.width, gameSize.height);
    }

    /**
     * Change la pose du joueur (image, origine et boîte de collision).
     * Quand l'image est retournée (joueur vers la gauche), Phaser la miroite dans
     * le cadre : l'origine passe de l'autre côté du cadre (1 - originX) pour que
     * le personnage reste centré sur le joueur, et la boîte de collision suit.
     */
    private setPlayerPose(pose: PlayerPose) {
        const flipped = this.player.flipX;
        if (pose === this.pose && flipped === this.poseFlipped) return;
        this.pose = pose;
        this.poseFlipped = flipped;

        const {
            texture,
            frame,
            frameWidth,
            originX: facingOriginX,
            originY,
            offsetY,
        } = PLAYER_POSES[pose];
        const originX = flipped ? 1 - facingOriginX : facingOriginX;
        const offsetX = originX * frameWidth - BODY_WIDTH / 2;
        this.player.setOrigin(originX, originY);
        if (pose === "walk" || pose === "walk-empty") {
            this.player.anims.play(
                pose === "walk" ? "player-walk" : "player-walk-empty",
                true,
            );
        } else {
            this.player.anims.stop();
            this.player.setTexture(texture, frame);
        }

        const body = this.player.body as Phaser.Physics.Arcade.Body;
        body.setSize(BODY_WIDTH, BODY_HEIGHT);
        body.setOffset(offsetX, offsetY);
    }

    /** Lance le bâton (touche K) : projectile horizontal dans le sens du joueur. */
    private throwWeapon() {
        const dir = this.player.flipX ? -1 : 1;

        const weapon = this.projectiles.create(
            this.player.x + dir * 20,
            this.player.y - 62,
            "weapon",
            "throw",
        ) as Phaser.Physics.Arcade.Image;
        weapon.setFlipX(dir === -1);
        weapon.setVelocityX(dir * THROW_SPEED);

        // Le corps suit le bâton (à droite du cadre, donc à gauche quand l'image est retournée).
        const body = weapon.body as Phaser.Physics.Arcade.Body;
        body.setSize(24, 64);
        body.setOffset(dir === -1 ? 4 : 46, 1);

        this.time.delayedCall((THROW_RANGE / THROW_SPEED) * 1000, () => {
            if (weapon.active) weapon.destroy();
        });
    }

    /**
     * Remet le joueur au point de départ quand il tombe dans un trou.
     * Un fondu au noir court cache le changement de position.
     */
    private respawn() {
        this.respawning = true;
        this.attacking = false;
        this.projectiles.clear(true, true);
        const body = this.player.body as Phaser.Physics.Arcade.Body;
        body.setVelocity(0, 0);

        const camera = this.cameras.main;
        camera.fadeOut(RESPAWN_FADE_OUT_MS, ...FADE_COLOR);
        camera.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
            body.reset(this.spawnPoint.x, this.spawnPoint.y);
            this.player.setFlipX(false);
            this.setPlayerPose("idle");
            camera.centerOn(this.spawnPoint.x, this.spawnPoint.y);
            camera.fadeIn(RESPAWN_FADE_IN_MS, ...FADE_COLOR);
            this.respawning = false;
        });
    }
}
