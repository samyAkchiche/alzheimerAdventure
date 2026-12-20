import Phaser from "phaser";

const PLAYER_SPEED = 160;

/**
 * Scène de niveau. Charge une carte Tiled (JSON) depuis public/maps
 * et crée les couches de tuiles ainsi qu'un joueur déplaçable.
 */
export default class LevelScene extends Phaser.Scene {
  private player!: Phaser.GameObjects.Rectangle;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keys!: Record<"Z" | "Q" | "S" | "D" | "W" | "A", Phaser.Input.Keyboard.Key>;

  constructor() {
    super("Level");
  }

  preload() {
    this.load.tilemapTiledJSON("level-01", "maps/level-01.json");
  }

  create() {
    // Texture de tuiles générée au démarrage (à remplacer par un vrai tileset Tiled).
    this.makeTileTexture("tiles", 32, 2, ["#3f6212", "#854d0e"]);

    const map = this.make.tilemap({ key: "level-01" });
    const tileset = map.addTilesetImage("tiles", "tiles", 32, 32, 0, 0);
    if (tileset) {
      map.createLayer("ground", tileset, 0, 0);
    }

    const start = map.findObject("objects", (obj) => obj.name === "spawn");
    const x = start?.x ?? 64;
    const y = start?.y ?? 64;

    this.player = this.add.rectangle(x, y, 24, 24, 0xfbbf24);
    this.physics.add.existing(this.player);
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    body.setCollideWorldBounds(true);

    this.cameras.main.setBounds(0, 0, map.widthInPixels, map.heightInPixels);
    this.cameras.main.startFollow(this.player);

    const keyboard = this.input.keyboard!;
    this.cursors = keyboard.createCursorKeys();
    // Support AZERTY et QWERTY : ZQSD et WASD.
    this.keys = keyboard.addKeys("Z,Q,S,D,W,A") as typeof this.keys;
  }

  update() {
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    const left = this.cursors.left.isDown || this.keys.Q.isDown || this.keys.A?.isDown;
    const right = this.cursors.right.isDown || this.keys.D.isDown;
    const up = this.cursors.up.isDown || this.keys.Z.isDown || this.keys.W?.isDown;
    const down = this.cursors.down.isDown || this.keys.S.isDown;

    const velocity = new Phaser.Math.Vector2(
      (right ? 1 : 0) - (left ? 1 : 0),
      (down ? 1 : 0) - (up ? 1 : 0),
    );
    velocity.normalize().scale(PLAYER_SPEED);
    body.setVelocity(velocity.x, velocity.y);
  }

  private makeTileTexture(
    key: string,
    size: number,
    count: number,
    colors: string[],
  ) {
    const g = this.make.graphics({ x: 0, y: 0 }, false);
    colors.slice(0, count).forEach((color, i) => {
      g.fillStyle(Phaser.Display.Color.HexStringToColor(color).color, 1);
      g.fillRect(0, i * size, size, size);
      g.lineStyle(1, 0x000000, 0.15);
      g.strokeRect(0, i * size, size, size);
    });
    g.generateTexture(key, size, size * count);
    g.destroy();
  }
}
