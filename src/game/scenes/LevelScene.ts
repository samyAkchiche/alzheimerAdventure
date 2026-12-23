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

/**
 * Scène du niveau 1 (plateformes).
 * La structure du niveau vient de la carte Tiled public/maps/level-01.json :
 * la couche "platforms" contient des rectangles avec une propriété "texture"
 * qui nomme le sprite à afficher, et la couche "objects" contient le point "spawn".
 */
export default class LevelScene extends Phaser.Scene {
  private player!: Phaser.GameObjects.Rectangle;
  private platforms!: Phaser.Physics.Arcade.StaticGroup;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keys!: Record<"Z" | "Q" | "D" | "W" | "A" | "SPACE", Phaser.Input.Keyboard.Key>;

  constructor() {
    super("Level");
  }

  preload() {
    this.load.tilemapTiledJSON("level-01", "maps/level-01.json");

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
    });

    const spawn = map.findObject("objects", (obj) => obj.name === "spawn");
    const startX = spawn && "x" in spawn ? spawn.x : 120;
    const startY = spawn && "y" in spawn ? spawn.y : 740;

    this.player = this.add.rectangle(startX, startY, 28, 36, 0xfbbf24);
    this.physics.add.existing(this.player);
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    body.setCollideWorldBounds(true);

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

    const jump =
      this.cursors.up.isDown ||
      this.keys.Z.isDown ||
      this.keys.W.isDown ||
      this.keys.SPACE.isDown;
    const onGround = body.blocked.down || body.touching.down;
    if (jump && onGround) {
      body.setVelocityY(-JUMP_VELOCITY);
    }
  }
}
