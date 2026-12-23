import Phaser from "phaser";

const PLAYER_SPEED = 220;
const JUMP_VELOCITY = 640;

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
  private keys!: Record<"Z" | "Q" | "D" | "W" | "A" | "SPACE", Phaser.Input.Keyboard.Key>;
  private isWalking = false;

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
    this.load.image("player-idle", "sprites/player_with_weapon.png");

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
    const startX = spawn && spawn.x !== undefined ? spawn.x : 120;
    const startY = spawn && spawn.y !== undefined ? spawn.y : 740;

    this.textures.get("player-idle").add("idle", 0, 48, 24, 81, 104);

    this.anims.create({
      key: "player-walk",
      frames: this.anims.generateFrameNumbers("player-walk", { start: 0, end: 4 }),
      frameRate: 8,
      repeat: -1,
    });

    this.player = this.physics.add.sprite(startX, startY, "player-idle", "idle");
    // Origine au centre du personnage, en bas : les pieds restent au sol.
    this.player.setOrigin(0.39, 1);
    this.player.setCollideWorldBounds(true);
    this.setPlayerBody(false);

    this.physics.add.collider(this.player, this.platforms);

    this.cameras.main.startFollow(this.player, true, 0.1, 0.1);
    this.cameras.main.setDeadzone(200, 150);

    const keyboard = this.input.keyboard!;
    this.cursors = keyboard.createCursorKeys();
    // AZERTY (ZQSD) et QWERTY (WASD), plus Espace pour sauter.
    this.keys = keyboard.addKeys("Z,Q,D,W,A,SPACE") as typeof this.keys;
  }

  update() {
    const body = this.player.body as Phaser.Physics.Arcade.Body;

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
    }

    const shouldWalk = moving && onGround;
    if (shouldWalk !== this.isWalking) {
      this.isWalking = shouldWalk;
      if (shouldWalk) {
        this.setPlayerBody(true);
        this.player.anims.play("player-walk", true);
      } else {
        this.player.anims.stop();
        this.player.setTexture("player-idle", "idle");
        this.setPlayerBody(false);
      }
    }
  }

  /**
   * Boîte de collision du joueur (30x88, collée aux pieds).
   * Les images d'arrêt (81x104) et de marche (89x106) n'ont pas la même taille,
   * donc le décalage change avec la pose.
   */
  private setPlayerBody(walking: boolean) {
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    body.setSize(30, 88);
    body.setOffset(walking ? 19.7 : 16.6, walking ? 18 : 16);
  }
}
