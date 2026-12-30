import "./index.css";
import { AbsoluteFill, Composition } from "remotion";

const EmptyReel: React.FC = () => {
  return <AbsoluteFill style={{ backgroundColor: "#000" }} />;
};

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="Rolka"
      component={EmptyReel}
      durationInFrames={300}
      fps={30}
      width={1080}
      height={1920}
    />
  );
};
