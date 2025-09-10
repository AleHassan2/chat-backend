import _ from "lodash";

function isNonEmptyArray(arr) {
  return _.isArray(arr) && arr.length > 0; // Return a boolean value
}

export { isNonEmptyArray };
