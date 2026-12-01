

 
export const enum DirectionId {
    Undefined,
    Left,
    Right,
    Up,
    Down,
}

 
export const enum SymmetryTypeId {
    None                = -1,
    UpToDown            = 0,
    UpRightToDownLeft   = 1,
    LeftToRight         = 2,
    UpLeftToDownRight   = 3,
    Rotation            = 4,
}

export const enum BoardViewTransformId {
    Identity      = 0,
    Rotate90      = 1,
    Rotate180     = 2,
    Rotate270     = 3,
    FlipH         = 4,
    FlipV         = 5,
    Transpose     = 6,
    AntiTranspose = 7,
}
