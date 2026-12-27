import { Group } from 'three';

/** Three normally updates every descendant's world matrix even in a hidden subtree.
 * Only use for visual rigs whose hidden children aren't queried for world poses. */
export class VisibleGroup extends Group {
  override updateMatrixWorld(force?: boolean) {
    if (this.visible) super.updateMatrixWorld(force);
  }
}
