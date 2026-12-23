import Phaser from "phaser";
import { playSound } from "../../sound/sound";

type PlayerPose = "idle" | "walk" | "jump" | "slash";

const PLAYER_SPEED = 220;
const JUMP_VELOCITY = 640;
// Durée (ms) pendant laquelle la pose d'attaque reste affichée.
const ATTACK_DURATION_MS = 250;
// Distance (px) entre le bas de la carte et la limite de chute : sous cette
// limite, le joueur est dans un trou et réapparaît au point de départ.
const FALL_MARGIN = 40;
// Durées (ms) et couleur du fondu de l'écran lors d'une réapparition.
const RESPAWN_FADE_OUT_MS = 180;
const RESPAWN_FADE_IN_MS = 240;
const FADE_COLOR = [15, 23, 42] as const;

// Chaque pose a sa propre image (taille différente). L'origine et le décalage
// du corps sont réglés pour que les pieds restent au même endroit (corps 30x88
// collé aux pieds) quand la pose change.
const PLAYER_POSES: Record<
  PlayerPose,
  {
    texture: string;
    frame: string;
    originX: number;
    originY: number;
    offsetX: number;
    offsetY: number;
  }
> = {
  idle: {
    texture: "player-idle",
    frame: "idle",
    originX: 0.39,
    originY: 1,
    offsetX: 16.6,
    offsetY: 16,
  },
  // La marche utilise la planche "player-walk" (animation), texture et cadre ignorés.
  walk: {
    texture: "player-walk",
    frame: "",
    originX: 0.39,
    originY: 1,
    offsetX: 19.7,
    offsetY: 18,
  },
  // Image de saut 139x115 : les pieds sont 2 px au-dessus du bas du cadre.
  jump: {
    texture: "player-jump",
    frame: "jump",
    originX: 39 / 139,
    originY: 114 / 115,
    offsetX: 24,
    offsetY: 26,
  },
  // Image d'attaque 174x106 : le personnage est à gauche, l'arc de slash à droite.
  slash: {
    texture: "player-slash",
    frame: "slash",
    originX: 40.5 / 174,
    originY: 1,
    offsetX: 25.5,
    offsetY: 18,
  },
};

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
 * qui nomme le sprite à afficher, et la couche "objects" contient le point "spawn".
 */
export default class LevelScene extends Phaser.Scene {
  private player!: Phaser.Physics.Arcade.Sprite;
  private platforms!: Phaser.Physics.Arcade.StaticGroup;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keys!: Record<
    "Z" | "Q" | "D" | "W" | "A" | "SPACE" | "J",
    Phaser.Input.Keyboard.Key
  >;
  private pose: PlayerPose | null = null;
  private spawnPoint = { x: 120, y: 740 };
  private fallLimit = 920;
  private respawning = false;
  private attacking = false;
  private attackTimer = 0;

  constructor() {
    super("Level");
  }

  preload() {
    this.load.tilemapTiledJSON("level-01", "maps/level-01.json");
    // Planche de marche avec canne : 5 images de 89x106 côte à côte (445x106).
    this.load.spritesheet("player-walk", "sprites/mouvements/player_mouvement_with_weapon.png", {
      frameWidth: 89,
      frameHeight: 106,
    });
    // Pose à l'arrêt : image 224x152, le personnage occupe la zone 48,24 - 81x104.
    this.load.image("player-idle", "sprites/player/player_with_weapon.png");
    // Pose de saut : image 224x152, le dessin occupe la zone 43,12 - 139x115.
    this.load.image("player-jump", "sprites/player/player_jump.png");
    // Attaque à la canne : image 224x152, le dessin occupe la zone 43,21 - 174x106.
    this.load.image("player-slash", "sprites/player/attacks/slash_attack.png");

    const base = "sprites/worldOne/platforms/";
    this.load.image("floor_one", `${base}floor_one.png`);
    this.load.image("floor_two", `${base}floor_two.png`);
    this.load.image("floor_three", `${base}floor_three.png`);
    this.load.image("floating_one", `${base}floatings/floating_one.png`);
    this.load.image("floating_two", `${base}floatings/floating_two.png`);
    this.load.image("floating_three", `${base}floatings/floating_three.png`);
  }

  create() {
    const map = this.make.tilemap({ key: "level-01" });
    const width = map.widthInPixels;
    const height = map.heightInPixels;

    this.physics.world.setBounds(0, 0, width, height);
    this.cameras.main.setBounds(0, 0, width, height);

    // Plateformes solides créées à partir de la couche d'objets Tiled.
    this.platforms = this.physics.add.staticGroup();
    const layer = map.getObjectLayer("platforms");
    layer?.objects.forEach((obj) => {
      const texture = obj.properties?.find(
        (p: { name: string; value: unknown }) => p.name === "texture",
      )?.value as string | undefined;
      if (!texture || !(PLATFORM_SPRITES as readonly string[]).includes(texture)) return;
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
      const inset = SURFACE_INSET[texture as keyof typeof SURFACE_INSET] ?? 0;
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

    this.textures.get("player-idle").add("idle", 0, 48, 24, 81, 104);
    this.textures.get("player-jump").add("jump", 0, 43, 12, 139, 115);
    this.textures.get("player-slash").add("slash", 0, 43, 21, 174, 106);

    this.anims.create({
      key: "player-walk",
      frames: this.anims.generateFrameNumbers("player-walk", { start: 0, end: 4 }),
      frameRate: 8,
      repeat: -1,
    });

    this.player = this.physics.add.sprite(this.spawnPoint.x, this.spawnPoint.y, "player-idle", "idle");
    this.player.setCollideWorldBounds(true);
    this.setPlayerPose("idle");

    this.physics.add.collider(this.player, this.platforms);

    this.cameras.main.startFollow(this.player, true, 0.1, 0.1);
    this.cameras.main.setDeadzone(200, 150);

    const keyboard = this.input.keyboard!;
    this.cursors = keyboard.createCursorKeys();
    // AZERTY (ZQSD) et QWERTY (WASD), Espace pour sauter, J pour attaquer.
    this.keys = keyboard.addKeys("Z,Q,D,W,A,SPACE,J") as typeof this.keys;
  }

  update(_time: number, delta: number) {
    const body = this.player.body as Phaser.Physics.Arcade.Body;

    // Pendant la réapparition (fondu au noir), le joueur ne répond pas.
    if (this.respawning) return;

    // Chute dans un trou : retour au point de départ.
    if (this.player.y > this.fallLimit) {
      this.respawn();
      return;
    }

    const left = this.cursors.left.isDown || this.keys.Q.isDown || this.keys.A.isDown;
    const right = this.cursors.right.isDown || this.keys.D.isDown;
    body.setVelocityX((right ? 1 : 0) * PLAYER_SPEED - (left ? 1 : 0) * PLAYER_SPEED);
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
    if (jump && onGround) {
      body.setVelocityY(-JUMP_VELOCITY);
      playSound("jump");
    }

    // Attaque à la canne : un appui sur J lance une attaque courte.
    if (Phaser.Input.Keyboard.JustDown(this.keys.J) && !this.attacking) {
      this.attacking = true;
      this.attackTimer = ATTACK_DURATION_MS;
    }
    if (this.attacking) {
      this.attackTimer -= delta;
      if (this.attackTimer <= 0) {
        this.attacking = false;
      }
    }

    const nextPose: PlayerPose = this.attacking
      ? "slash"
      : !onGround
        ? "jump"
        : moving
          ? "walk"
          : "idle";
    this.setPlayerPose(nextPose);
  }

  /** Change la pose du joueur (image, origine et boîte de collision). */
  private setPlayerPose(pose: PlayerPose) {
    if (pose === this.pose) return;
    this.pose = pose;

    const { texture, frame, originX, originY, offsetX, offsetY } = PLAYER_POSES[pose];
    this.player.setOrigin(originX, originY);
    if (pose === "walk") {
      this.player.anims.play("player-walk", true);
    } else {
      this.player.anims.stop();
      this.player.setTexture(texture, frame);
    }

    const body = this.player.body as Phaser.Physics.Arcade.Body;
    body.setSize(30, 88);
    body.setOffset(offsetX, offsetY);
  }

  /**
   * Remet le joueur au point de départ quand il tombe dans un trou.
   * Un fondu au noir court cache le changement de position.
   */
  private respawn() {
    this.respawning = true;
    this.attacking = false;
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
